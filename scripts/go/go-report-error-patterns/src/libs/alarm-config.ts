import type { GOScript } from '@go-automation/go-script';
import { parseAwsProfileEntries } from '@pagopa/go-aws/profiles';
import { GOPathType } from '@pagopa/go-common/files';
import { GOJSONFileImporter } from '@pagopa/go-common/importers';
import { isPlainObject } from '@pagopa/go-common/utils';
import type { AlarmAnalysisConfig } from '../types/AlarmAnalysisConfig.js';
import type { GoReportErrorPatternsConfig } from '../types/GoReportErrorPatternsConfig.js';
import type { AlarmPatternConfigFile } from '../types/PatternTypes.js';
import { parseDateInput } from './alarm-evaluator.js';
import { resolveAlarmQuery } from './query-templates.js';

/**
 * Loads and validates every entry before the script connects to AWS.
 * @param script - Script providing configuration, paths and logging
 * @returns Resolved alarm configurations in file order
 */
export async function loadAlarmConfigs(script: GOScript): Promise<ReadonlyArray<AlarmAnalysisConfig>> {
  const { configFile, awsProfiles } = await script.getConfiguration<GoReportErrorPatternsConfig>();
  const inputPath = script.paths.resolvePath(configFile, GOPathType.CONFIG);
  script.logger.info(`File di configurazione: ${inputPath}`);
  const raw = await new GOJSONFileImporter<unknown>({ inputPath }).import();
  if (raw === undefined) {
    throw new Error(`File di configurazione vuoto: "${inputPath}"`);
  }
  return prepareAlarmConfigs(raw, awsProfiles);
}

/**
 * Validates a config object or array and resolves queries, profiles and defaults for all alarms.
 * @param raw - Unvalidated JSON content
 * @param awsProfiles - Default profiles from the command line
 * @returns Entries ready for analysis
 */
export function prepareAlarmConfigs(
  raw: unknown,
  awsProfiles?: ReadonlyArray<string>,
): ReadonlyArray<AlarmAnalysisConfig> {
  // The same names GOScript builds its clients from: a `profile:fallback` entry registers just `profile`.
  const { profileNames } = parseAwsProfileEntries(awsProfiles ?? []);
  const entries: ReadonlyArray<unknown> = Array.isArray(raw) ? raw : [raw];
  return entries.map((entry, index) => {
    assertAlarmConfig(entry, index);
    const alarmQuery = resolveAlarmQuery(entry);
    const start = parseDateInput(entry.alarmHistoryStartDate);
    const end = parseDateInput(entry.alarmHistoryEndDate);
    if (start > end) {
      throw new Error(`Intervallo storico non valido per l'allarme "${entry.alarmName}".`);
    }

    const patternEngine = entry.patternEngine ?? 'drain';
    return {
      alarmName: entry.alarmName,
      alarmQuery,
      timeRange: { start, end },
      profiles: resolveProfiles(entry, profileNames),
      timeWindowExtraSeconds: entry.timeWindowExtraSeconds ?? entry.bufferSeconds ?? 0,
      patternEngine,
      resolveStaticTokens: entry.resolveStaticTokens ?? patternEngine === 'drain',
    };
  });
}

function assertAlarmConfig(value: unknown, index: number): asserts value is AlarmPatternConfigFile {
  if (!isPlainObject(value)) {
    throw new Error(`La voce ${index + 1} della configurazione deve essere un oggetto.`);
  }
  const alarmName = value['alarmName'];
  const context = typeof alarmName === 'string' ? `l'allarme "${alarmName}"` : `la voce ${index + 1}`;
  if (Object.hasOwn(value, 'queryAwsCloudWatch')) {
    throw new Error(
      `Configurazione legacy per ${context}: rimuovere queryAwsCloudWatch e usare un modello di query oppure query con lines e patternField.`,
    );
  }
  assertAlarmFields(value, context);

  const query = value['query'];
  if (
    query !== undefined &&
    (!isPlainObject(query) ||
      typeof query['patternField'] !== 'string' ||
      !Array.isArray(query['lines']) ||
      !query['lines'].every((line: unknown) => typeof line === 'string'))
  ) {
    throw new Error(`query non valida per ${context}: specificare lines e patternField.`);
  }

  const variables = value['queryVariables'];
  if (
    variables !== undefined &&
    (!isPlainObject(variables) ||
      !Object.values(variables).every(
        (item) => typeof item === 'string' || (typeof item === 'number' && Number.isFinite(item)),
      ))
  ) {
    throw new Error(`queryVariables non valido per ${context}: specificare un oggetto con valori stringa o numerici.`);
  }
}

function assertAlarmFields(value: Readonly<Record<string, unknown>>, context: string): void {
  const alarmName = value['alarmName'];
  if (typeof alarmName !== 'string' || alarmName.trim() === '') {
    throw new Error(`alarmName obbligatorio per ${context}.`);
  }

  for (const field of ['alarmHistoryStartDate', 'alarmHistoryEndDate']) {
    if (typeof value[field] !== 'string' && typeof value[field] !== 'number') {
      throw new Error(`${field} non valido per ${context}: usare una data ISO o un timestamp.`);
    }
  }
  for (const field of ['profile', 'logGroup', 'queryTemplate']) {
    if (value[field] !== undefined && typeof value[field] !== 'string') {
      throw new Error(`${field} deve essere una stringa per ${context}.`);
    }
  }
  for (const field of ['timeWindowExtraSeconds', 'bufferSeconds']) {
    const seconds = value[field];
    if (seconds !== undefined && (typeof seconds !== 'number' || !Number.isFinite(seconds))) {
      throw new Error(`${field} deve essere un numero finito per ${context}.`);
    }
  }

  const engine = value['patternEngine'];
  if (engine !== undefined && engine !== 'drain' && engine !== 'cloudwatch') {
    throw new Error(`patternEngine non valido per ${context}: usare "drain" o "cloudwatch".`);
  }
  const resolveStaticTokens = value['resolveStaticTokens'];
  if (resolveStaticTokens !== undefined && typeof resolveStaticTokens !== 'boolean') {
    throw new Error(`resolveStaticTokens deve essere un booleano per ${context}.`);
  }
}

// The AWS clients only know the profiles passed with --aws-profiles, so an alarm can narrow them but not add one.
function resolveProfiles(entry: AlarmPatternConfigFile, awsProfiles: ReadonlyArray<string>): ReadonlyArray<string> {
  if (awsProfiles.length === 0) {
    throw new Error(`Nessun profilo AWS per l'allarme "${entry.alarmName}": specificare "--aws-profiles".`);
  }
  if (!entry.profile) return awsProfiles;
  if (!awsProfiles.includes(entry.profile)) {
    throw new Error(
      `Il profilo "${entry.profile}" dell'allarme "${entry.alarmName}" non è tra quelli di --aws-profiles (${awsProfiles.join(', ')}).`,
    );
  }
  return [entry.profile];
}
