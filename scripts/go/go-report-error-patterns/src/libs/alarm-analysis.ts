import type { GOScript } from '@go-automation/go-script';
import { AWSAccountProfileSet } from '@pagopa/go-aws';
import { AWSCloudWatchAlarmsService } from '@pagopa/go-aws/cloudwatch-alarms';
import { AWSCloudWatchLogsService } from '@pagopa/go-aws/cloudwatch-logs';
import type {
  AWSCloudWatchLogsQueryService,
  AWSCloudWatchLogsTimeRange,
} from '@pagopa/go-aws/cloudwatch-logs/insights';
import { getErrorMessage } from '@pagopa/go-common/errors';
import type { GOLogger } from '@pagopa/go-common/logging';
import { formatBytes } from '@pagopa/go-common/utils';
import type { AlarmAnalysisConfig } from '../types/AlarmAnalysisConfig.js';
import type { AlarmLogRow } from '../types/AlarmLogRow.js';
import type { GeneratedReports } from '../types/GeneratedReports.js';
import type { GoReportErrorPatternsConfig } from '../types/GoReportErrorPatternsConfig.js';
import type { LogCacheKey } from '../types/LogCacheKey.js';
import type { OccurrenceRowSource } from '../types/OccurrenceRowSource.js';
import type { AlarmOccurrence } from '../types/AlarmOccurrence.js';
import type { OccurrenceQueryResult } from '../types/PatternTypes.js';
import { extractAlarmOccurrenceWindow, isStaticThresholdOperator } from './alarm-evaluator.js';
import { buildDrainPatterns } from './drain-patterns.js';
import { OccurrenceLogCache } from './log-cache.js';
import { readLogsForWindow, warnIfTruncated } from './log-reader.js';
import { describeWindows } from './occurrence-windows.js';
import { applyPatternResolutions, queryPatternsForOccurrence, resolvePatternTokens } from './pattern-analyzer.js';
import { composeLogReadQuery, describeAlarmQuery } from './query-templates.js';
import { buildAllReports, printAllReports } from './report.js';

type OccurrenceQueryFn<TResult> = (occurrence: AlarmOccurrence) => Promise<TResult>;
type RowCache = Pick<OccurrenceLogCache, 'find' | 'save' | 'rows'>;

/**
 * Analyzes an alarm on each configured AWS profile and builds its three reports.
 * @param script - Script providing AWS clients and logging
 * @param config - Validated alarm configuration
 * @returns Reports for each profile
 */
export async function analyzeAlarm(
  script: GOScript,
  config: AlarmAnalysisConfig,
): Promise<ReadonlyArray<GeneratedReports>> {
  const { alarmName, alarmQuery, timeRange, patternEngine } = config;
  const { cacheRefresh } = await script.getConfiguration<GoReportErrorPatternsConfig>();
  script.logger.info(`Analisi configurazione per allarme: "${alarmName}"`);
  script.logger.info(`Intervallo ricerca allarme: ${timeRange.start.toISOString()} -> ${timeRange.end.toISOString()}`);
  script.logger.info(describeAlarmQuery(alarmQuery));
  script.logger.info(`Log Group: ${alarmQuery.logGroup}`);

  const reports: GeneratedReports[] = [];
  for (const profile of config.profiles) {
    script.logger.section(`Esecuzione su profilo AWS: ${profile}`);
    const clients = script.aws.clients.get(profile);
    const alarmsService = new AWSCloudWatchAlarmsService(clients.cloudWatch);
    const logsService = new AWSCloudWatchLogsService(new AWSAccountProfileSet(script.aws.clients, [profile]));

    script.logger.info(`Recupero transizioni di stato dell'allarme "${alarmName}"...`);
    const transitions = await alarmsService.describeAlarmStateTransitions({ alarmName, timeRange });
    script.logger.info(`Trovate ${transitions.length} transizioni verso ALARM.`);
    const operator =
      transitions.length > 0 ? await readComparisonOperator(alarmsService, alarmName, script.logger) : undefined;
    const occurrences = transitions
      .map((transition) => extractAlarmOccurrenceWindow(transition, config.timeWindowExtraSeconds, operator))
      .filter((occurrence): occurrence is AlarmOccurrence => occurrence !== undefined);

    const cache = new OccurrenceLogCache(
      (fileName) => script.paths.getCacheFilePath(fileName),
      profile,
      clients.getRegion(),
      cacheRefresh === true,
    );
    const patterns = await analyzeLogOccurrences(script.logger, logsService, config, occurrences, cache);
    const generated = buildAllReports(profile, alarmName, patterns, { alarmQuery, patternEngine, timeRange });
    printAllReports(script, generated);
    reports.push(generated);
  }
  return reports;
}

/**
 * Reads the comparison operator that selects the datapoints above the threshold, warning when the windows fall back
 * to every evaluated datapoint. An AWS error is not a fallback: it stops the analysis like any other AWS error.
 * @param service - Alarms reader of the profile
 * @param alarmName - Alarm whose history is analyzed
 * @param logger - Script logger
 * @returns The operator, or undefined when the alarm was not found
 */
export async function readComparisonOperator(
  service: Pick<AWSCloudWatchAlarmsService, 'describeAlarmComparisonOperator'>,
  alarmName: string,
  logger: Pick<GOLogger, 'warning'>,
): Promise<string | undefined> {
  const operator = await service.describeAlarmComparisonOperator(alarmName);
  if (!isStaticThresholdOperator(operator)) {
    const reason = operator === undefined ? 'allarme non trovato' : `operatore ${operator} senza soglia statica`;
    logger.warning(`${reason} per "${alarmName}": le finestre coprono i periodi di tutti i datapoint valutati.`);
  }
  return operator;
}

/**
 * Runs the selected pattern engine and totals scan metrics for one profile.
 * @param logger - Script logger
 * @param service - Logs Insights reader for the profile
 * @param config - Validated alarm configuration
 * @param occurrences - Windows to analyze
 * @param cache - Rows already read and saved by the Drain engine for this profile
 * @returns Successful occurrence results in input order
 */
export async function analyzeLogOccurrences(
  logger: Pick<GOLogger, 'info' | 'text' | 'warning'>,
  service: Pick<AWSCloudWatchLogsQueryService, 'queryWithStatistics'>,
  config: AlarmAnalysisConfig,
  occurrences: ReadonlyArray<AlarmOccurrence>,
  cache: RowCache,
): Promise<ReadonlyArray<OccurrenceQueryResult>> {
  let queries = 0;
  let bytesScanned = 0;
  const reader: Pick<AWSCloudWatchLogsQueryService, 'queryWithStatistics'> = {
    async queryWithStatistics(...args) {
      const result = await service.queryWithStatistics(...args);
      queries += result.queryExecutions.length;
      bytesScanned += result.statistics.bytesScanned;
      return result;
    },
  };
  logger.info(`Motore dei pattern: ${config.patternEngine}`);

  const results =
    config.patternEngine === 'drain'
      ? await analyzeWithDrain(logger, reader, config, occurrences, cache)
      : await analyzeWithCloudWatch(logger, reader, config, occurrences);
  logger.info(`Query eseguite: ${queries} · byte analizzati: ${formatBytes(bytesScanned)}`);

  if (
    results.length > 0 &&
    results.length === occurrences.length &&
    results.every(({ patterns }) => patterns.length === 0)
  ) {
    const variables = JSON.stringify(config.alarmQuery.variables);
    logger.warning(
      `Nessuna riga per l'allarme "${config.alarmName}" con le variabili ${variables}. Controlla il nome o imposta queryVariables.`,
    );
  }
  return results;
}

async function analyzeWithDrain(
  logger: Pick<GOLogger, 'info' | 'text' | 'warning'>,
  reader: Pick<AWSCloudWatchLogsQueryService, 'queryWithStatistics'>,
  config: AlarmAnalysisConfig,
  occurrences: ReadonlyArray<AlarmOccurrence>,
  cache: RowCache,
): Promise<ReadonlyArray<OccurrenceQueryResult>> {
  const { logGroup, query } = config.alarmQuery;
  const queryString = composeLogReadQuery(query);
  let totalRows = 0;
  const sources = await queryOccurrences(
    logger,
    occurrences,
    'Lettura righe',
    async (occurrence): Promise<OccurrenceRowSource> => {
      const keys: LogCacheKey[] = [];
      for (const [index, window] of occurrence.queryWindows.entries()) {
        const label = occurrence.queryWindows.length > 1 ? `finestra ${index + 1}: ` : '';
        const key = {
          alarmName: config.alarmName,
          logGroup,
          query: queryString,
          start: window.start.toISOString(),
          end: window.end.toISOString(),
        };
        let entry = await cache.find(key);
        if (entry === undefined) {
          const read = await readLogsForWindow(reader, logGroup, queryString, occurrence, window, logger);
          entry = await cache.save(key, read);
          logger.text(
            `  -> ${label}${read.rowsReceived} righe (${formatBytes(read.statistics.bytesScanned)} analizzati), salvate in cache.`,
          );
        } else {
          warnIfTruncated(logger, occurrence, window, entry, ' (dalla cache)');
          logger.text(`  -> ${label}${entry.rowsReceived} righe dalla cache.`);
        }
        totalRows += entry.rowCount;
        keys.push(key);
      }
      return { occurrence, rows: () => concatRows(cache, keys) };
    },
  );

  const results = await buildDrainPatterns(sources, config.resolveStaticTokens, (template, resolved) => {
    logger.text(`  Pattern risolto: "${template}" → "${resolved}"`);
  });
  const patterns = new Set(results.flatMap((result) => result.patterns.map(({ pattern }) => pattern)));
  logger.info(`Pattern estratti con Drain: ${patterns.size} su ${totalRows} righe.`);
  return results;
}

async function* concatRows(cache: RowCache, keys: ReadonlyArray<LogCacheKey>): AsyncGenerator<AlarmLogRow> {
  // The windows are sorted and disjoint, so their rows chain in training order.
  for (const key of keys) yield* cache.rows(key);
}

async function analyzeWithCloudWatch(
  logger: Pick<GOLogger, 'info' | 'text' | 'warning'>,
  reader: Pick<AWSCloudWatchLogsQueryService, 'queryWithStatistics'>,
  config: AlarmAnalysisConfig,
  occurrences: ReadonlyArray<AlarmOccurrence>,
): Promise<ReadonlyArray<OccurrenceQueryResult>> {
  const { logGroup, query } = config.alarmQuery;
  const results = await queryOccurrences(logger, occurrences, 'Esecuzione query pattern', async (occurrence) => {
    const result = await queryPatternsForOccurrence(reader, logGroup, query, occurrence);
    logger.text(`  -> Rilevati ${result.patterns.length} pattern.`);
    return result;
  });
  if (!config.resolveStaticTokens) return results;

  logger.info('Risoluzione token statici nei pattern...');
  const windowsByPattern = new Map<string, ReadonlyArray<AWSCloudWatchLogsTimeRange>[]>();
  for (const { occurrence, patterns } of results) {
    for (const pattern of new Set(patterns.map((item) => item.pattern))) {
      const windows = windowsByPattern.get(pattern) ?? [];
      windows.push(occurrence.queryWindows);
      windowsByPattern.set(pattern, windows);
    }
  }

  const resolutions = new Map<string, string>();
  for (const [pattern, windows] of windowsByPattern) {
    const resolved = await resolvePatternTokens(reader, logGroup, pattern, windows, query, logger);
    if (resolved !== pattern) {
      resolutions.set(pattern, resolved);
      logger.text(`  Pattern risolto: "${pattern}" → "${resolved}"`);
    }
  }
  return resolutions.size > 0 ? applyPatternResolutions(results, resolutions) : results;
}

async function queryOccurrences<T>(
  logger: Pick<GOLogger, 'info'>,
  occurrences: ReadonlyArray<AlarmOccurrence>,
  action: string,
  query: OccurrenceQueryFn<T>,
): Promise<T[]> {
  const results: T[] = [];
  for (const [index, occurrence] of occurrences.entries()) {
    const timestamp = occurrence.timestamp.toISOString();
    logger.info(
      `[${index + 1}/${occurrences.length}] ${action} per allarme delle ${timestamp} (${describeWindows(occurrence.queryWindows)})...`,
    );
    try {
      results.push(await query(occurrence));
    } catch (error: unknown) {
      // A report built on the remaining occurrences would look complete, so the whole analysis stops.
      throw new Error(`${action} non riuscita per l'allarme delle ${timestamp}: ${getErrorMessage(error)}`, {
        cause: error,
      });
    }
  }
  return results;
}
