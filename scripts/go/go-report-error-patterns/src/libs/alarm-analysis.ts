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
import type { GoReportErrorPatternsConfig } from '../types/GoReportErrorPatternsConfig.js';
import type { OccurrenceRowSource } from '../types/OccurrenceRowSource.js';
import type { AlarmOccurrence, OccurrenceQueryResult } from '../types/PatternTypes.js';
import { extractAlarmOccurrenceWindow } from './alarm-evaluator.js';
import { buildDrainPatterns } from './drain-patterns.js';
import { OccurrenceLogCache } from './log-cache.js';
import { readLogsForOccurrence, warnIfTruncated } from './log-reader.js';
import { applyPatternResolutions, queryPatternsForOccurrence, resolvePatternTokens } from './pattern-analyzer.js';
import { composeLogReadQuery, composePatternQuery } from './query-templates.js';
import { buildAllReports, printAllReports, type GeneratedReports } from './report.js';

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
  const { alarmName, alarmQuery, timeRange } = config;
  const { cacheRefresh } = await script.getConfiguration<GoReportErrorPatternsConfig>();
  const variables = Object.entries(alarmQuery.variables)
    .filter(([name]) => name !== 'alarmName')
    .map(([name, value]) => `${name}=${value}`)
    .join(', ');
  script.logger.info(`Analisi configurazione per allarme: "${alarmName}"`);
  script.logger.info(`Intervallo ricerca allarme: ${timeRange.start.toISOString()} -> ${timeRange.end.toISOString()}`);
  const queryLabel =
    alarmQuery.templateId === undefined ? 'Query manuale' : `Modello di query: ${alarmQuery.templateId}`;
  script.logger.info(variables === '' ? queryLabel : `${queryLabel} (${variables})`);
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
    const occurrences = transitions
      .map((transition) => extractAlarmOccurrenceWindow(transition, config.timeWindowExtraSeconds))
      .filter((occurrence): occurrence is AlarmOccurrence => occurrence !== undefined);

    const cache = new OccurrenceLogCache(
      (fileName) => script.paths.getCacheFilePath(fileName),
      profile,
      clients.getRegion(),
      cacheRefresh === true,
    );
    const patterns = await analyzeLogOccurrences(script.logger, logsService, config, occurrences, cache);
    const generated = buildAllReports(profile, alarmName, patterns);
    printAllReports(script, generated);
    reports.push(generated);
  }
  return reports;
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
      const key = {
        alarmName: config.alarmName,
        logGroup,
        query: queryString,
        start: occurrence.queryStartTime.toISOString(),
        end: occurrence.queryEndTime.toISOString(),
      };
      let entry = await cache.find(key);
      if (entry === undefined) {
        const read = await readLogsForOccurrence(reader, logGroup, queryString, occurrence, logger);
        entry = await cache.save(key, read);
        logger.text(
          `  -> ${read.rowsReceived} righe (${formatBytes(read.statistics.bytesScanned)} analizzati), salvate in cache.`,
        );
      } else {
        warnIfTruncated(logger, occurrence, entry.recordsMatched, entry.rowsReceived, ' (dalla cache)');
        logger.text(`  -> ${entry.rowsReceived} righe dalla cache.`);
      }
      totalRows += entry.rowCount;
      return { occurrence, rows: () => cache.rows(key) };
    },
  );

  const results = await buildDrainPatterns(sources, config.resolveStaticTokens, (template, resolved) => {
    logger.text(`  Pattern risolto: "${template}" → "${resolved}"`);
  });
  const patterns = new Set(results.flatMap((result) => result.patterns.map(({ pattern }) => pattern)));
  logger.info(`Pattern estratti con Drain: ${patterns.size} su ${totalRows} righe.`);
  return results;
}

async function analyzeWithCloudWatch(
  logger: Pick<GOLogger, 'info' | 'text' | 'warning'>,
  reader: Pick<AWSCloudWatchLogsQueryService, 'queryWithStatistics'>,
  config: AlarmAnalysisConfig,
  occurrences: ReadonlyArray<AlarmOccurrence>,
): Promise<ReadonlyArray<OccurrenceQueryResult>> {
  const { logGroup, query } = config.alarmQuery;
  const queryString = composePatternQuery(query);
  const results = await queryOccurrences(logger, occurrences, 'Esecuzione query pattern', async (occurrence) => {
    const result = await queryPatternsForOccurrence(reader, logGroup, queryString, occurrence);
    logger.text(`  -> Rilevati ${result.patterns.length} pattern.`);
    return result;
  });
  if (!config.resolveStaticTokens) return results;

  logger.info('Risoluzione token statici nei pattern...');
  const windowsByPattern = new Map<string, AWSCloudWatchLogsTimeRange[]>();
  for (const { occurrence, patterns } of results) {
    for (const pattern of new Set(patterns.map((item) => item.pattern))) {
      const windows = windowsByPattern.get(pattern) ?? [];
      windows.push({ start: occurrence.queryStartTime, end: occurrence.queryEndTime });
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
    const start = occurrence.queryStartTime.toISOString();
    const end = occurrence.queryEndTime.toISOString();
    logger.info(
      `[${index + 1}/${occurrences.length}] ${action} per allarme delle ${timestamp} (finestra: ${start} -> ${end})...`,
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
