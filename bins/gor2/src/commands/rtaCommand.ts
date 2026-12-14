import type { RtaCheckRow, RunbookCheckAccounts, RunbookCheckContext } from '@go-automation/go-watchtower-runbook';
import { AWSProvider } from '@pagopa/go-aws/all';
import { GOHttpClient } from '@pagopa/go-common/http';
import { GOLogger } from '@pagopa/go-common/logging';
import type { ServiceRegistryResolverFn } from '@pagopa/go-runbook/toolkits/common';

import { RunStore } from '../run/RunStore.js';
import { loadRuntime } from '../rta/loadRuntime.js';
import { QueryRecorder } from '../rta/QueryRecorder.js';
import { OCCURRENCE_SCOPE } from '../rta/queryIdentity.js';
import { RecordingAccountsPort } from '../rta/RecordingAccountsPort.js';
import { RecordingLogsService } from '../rta/RecordingLogsService.js';
import type { AccountOptions } from '../types/AccountOptions.js';
import type { AwsOptions } from '../types/AwsOptions.js';
import type { CodeModel } from '../types/CodeModel.js';
import type { RecordedOccurrence } from '../types/RecordedOccurrence.js';
import type { RtaRecording } from '../types/RtaRecording.js';
import type { RtaTargetOutcome } from '../types/RtaTargetOutcome.js';
import type { RunbookRuntime } from '../types/RunbookRuntime.js';
import type { ScaffoldRecord } from '../types/ScaffoldRecord.js';
import { environmentPairs, resolveWatchtowerTargets, watchtowerFromEnv } from '../watchtower/watchtowerAccess.js';

const DAY_MS = 86_400_000;
const NOTES = 160;
const MAX_ERRORS = 3;
const MAX_ERROR_LENGTH = 300;
const MATCH_OPTIONS = { includeIgnorable: false, includeIncomplete: false } as const;

/**
 * `rta`: compiles go-runbook, runs the catalog runbook on the recent Watchtower occurrences of each pair of one of its
 * alarms and one environment of that alarm, and compares the result with the linked analyses, recording every read for
 * `replay`. Each pair has its own outcome, so an environment with few occurrences is never hidden by a busy one. Reads are AWS and Watchtower only;
 * the comparison uses the local lexical matcher, so no evidence leaves the run.
 *
 * @param dir - The run folder
 * @param options - AWS profiles and region, logical accounts, window in days, occurrences per pair, environment
 * @param env - The environment, for the Watchtower configuration
 * @param now - The clock
 * @returns The result printed on stdout
 */
export async function rtaCommand(
  dir: string,
  options: {
    readonly aws: AwsOptions;
    readonly accounts: AccountOptions;
    readonly days: number;
    readonly max: number;
    readonly environment?: string;
  },
  env: NodeJS.ProcessEnv,
  now: Date,
): Promise<Record<string, unknown>> {
  const alarmNames = await runbookAlarmNames(dir);
  if (!Number.isInteger(options.days) || options.days < 1 || options.days > 90) throw new Error('--days must be 1..90');
  if (!Number.isInteger(options.max) || options.max < 1 || options.max > 50) throw new Error('--max must be 1..50');
  const { client, baseUrl } = watchtowerFromEnv(env);
  const runtime = await loadRuntime();
  const resolution = await resolveWatchtowerTargets(client, alarmNames);
  const pairs = await environmentPairs(client, resolution.targets, options.environment);
  const window = { dateFrom: new Date(now.getTime() - options.days * DAY_MS).toISOString(), dateTo: now.toISOString() };
  const recorder = new QueryRecorder();
  const provider = new AWSProvider({
    profiles: options.aws.profiles,
    region: options.aws.region,
    ...(options.aws.logFallbacksByProfile === undefined
      ? {}
      : { logFallbacksByProfile: options.aws.logFallbacksByProfile }),
  });
  const outcomes: RtaTargetOutcome[] = [
    ...resolution.missing.map((alarm) => ({ alarm, status: 'MISSING' as const })),
    ...resolution.ambiguous.map((alarm) => ({ alarm, status: 'AMBIGUOUS' as const })),
  ];
  const recorded: RecordedOccurrence[] = [];
  try {
    const accounts = recordingAccounts(runtime, provider, options, recorder);
    const servicesFor = recordingServices(runtime, provider, accounts.binding, recorder);
    for (const { target, environmentId, environmentName } of pairs) {
      const pair = { alarm: target.alarmName, env: environmentName, product: target.productName };
      const events = (
        await client.listAlarmEvents({
          alarmId: target.alarmId,
          productId: target.productId,
          environmentId,
          ...window,
        })
      ).toSorted((a, b) => b.firedAt.localeCompare(a.firedAt));
      const occurrences = events.slice(0, options.max);
      if (occurrences.length === 0) {
        outcomes.push({ ...pair, status: 'NO_OCCURRENCES', events: 0 });
        continue;
      }
      const context: RunbookCheckContext = {
        servicesFor,
        engineLogger: new GOLogger(),
        client,
        productId: target.productId,
        productName: target.productName,
        alarmName: target.alarmName,
        runbook: runtime.watchtowerRunbook.resolveRunbookCacheDescriptor(target.alarmName),
        awsProfiles: options.aws.profiles,
        analysisCache: new Map(),
        analysisMatcher: async (output, check, analysis, firedAt, matchOptions) => {
          await Promise.resolve();
          return runtime.watchtowerRunbook.matchAnalysis(output, check, analysis, firedAt, matchOptions);
        },
        matchOptions: MATCH_OPTIONS,
        force: true,
        accounts,
      };
      const report = await runtime.watchtowerRunbook.checkOccurrences({
        context,
        occurrences,
        reportInput: {
          watchtowerUrl: baseUrl,
          productId: target.productId,
          productName: target.productName,
          alarmId: target.alarmId,
          alarmName: target.alarmName,
          ...window,
          awsProfiles: options.aws.profiles,
          analysisMatcher: 'lexical',
        },
        concurrency: 1,
        onProgress: (event) => {
          if (event.kind === 'OCCURRENCE_STARTED') recorder.startOccurrence(event.occurrence.id);
        },
      });
      await RunStore.writeJson(
        dir,
        `rta/report-${safeName(target.alarmName)}-${safeName(environmentName)}.json`,
        report,
      );
      const byId = new Map(occurrences.map((event) => [event.id, event]));
      const rows = report.rows.flatMap((row): RecordedOccurrence[] => {
        const event = byId.get(row.event.id);
        if (event === undefined) return [];
        const analysis = event.analysisId === null ? undefined : context.analysisCache.get(event.analysisId);
        return [{ alarmName: target.alarmName, event, row, ...(analysis === undefined ? {} : { analysis }) }];
      });
      recorded.push(...rows);
      outcomes.push(targetOutcome(pair, events.length, rows));
    }
  } finally {
    provider.close();
  }
  const recording: RtaRecording = {
    region: options.aws.region,
    profiles: options.aws.profiles,
    directory: options.accounts.directory,
    occurrences: recorded,
    queries: recorder.queries,
    sources: recorder.sources,
  };
  await RunStore.writeJson(dir, 'rta/recording.json', recording);
  return {
    ok: outcomes.length > 0 && outcomes.every((outcome) => outcome.status === 'CHECKED' && outcome.complete === true),
    window: { from: window.dateFrom, to: window.dateTo, maxPerPair: options.max },
    targets: outcomes,
    recordedReads: recorder.queries.length,
    next: 'replay after changing the runbook; show file:rta/report-<alarm>-<env>.json for the rows',
  };
}

function recordingAccounts(
  runtime: RunbookRuntime,
  provider: AWSProvider,
  options: { readonly aws: AwsOptions; readonly accounts: AccountOptions },
  recorder: QueryRecorder,
): RunbookCheckAccounts {
  const config = runtime.runtime.toAwsAccountsConfig({
    directory: options.accounts.directory,
    ...(options.accounts.binding === undefined ? {} : { binding: options.accounts.binding }),
    permissionSets: options.accounts.permissionSets,
    region: options.aws.region,
    defaultBinding: 'profiles',
  });
  const port = runtime.runtime.createAwsAccountsPort(config, {
    profiles: provider.clients,
    monitoring: provider.services.cloudWatchLogs,
  });
  return {
    port: new RecordingAccountsPort(
      port,
      recorder,
      (inner, scope, sink) => new RecordingLogsService(inner, scope, sink),
    ),
    binding: config.binding,
    permissionSets: config.permissionSets ?? [],
  };
}

function recordingServices(
  runtime: RunbookRuntime,
  provider: AWSProvider,
  binding: string,
  recorder: QueryRecorder,
): ServiceRegistryResolverFn {
  const http = new GOHttpClient({});
  const reporter = runtime.engine.NOOP_RUNBOOK_REPORTER;
  if (binding === 'oam') {
    const base = runtime.runtime.buildServiceRegistry(provider.services, reporter, http);
    return async (target, activeOperations) => {
      await Promise.resolve();
      if (activeOperations === undefined) throw new Error('OAM services need the operations of the occurrence');
      const bound = runtime.runtime.bindServicesToOccurrence(base, { target, activeOperations, mode: 'oam-target' });
      return {
        services: {
          ...bound,
          cloudWatchLogs: new RecordingLogsService(bound.cloudWatchLogs, OCCURRENCE_SCOPE, recorder),
        },
        awsProfiles: provider.services.profileNames,
      };
    };
  }
  return async (target) => {
    const services = await provider.servicesFor(target);
    const registry = runtime.runtime.buildServiceRegistry(services, reporter, http);
    return {
      services: {
        ...registry,
        cloudWatchLogs: new RecordingLogsService(registry.cloudWatchLogs, OCCURRENCE_SCOPE, recorder),
      },
      awsProfiles: services.profileNames,
    };
  };
}

function targetOutcome(
  pair: { readonly alarm: string; readonly env: string; readonly product: string },
  events: number,
  rows: ReadonlyArray<RecordedOccurrence>,
): RtaTargetOutcome {
  const counts: Record<string, number> = {};
  for (const { row } of rows) counts[row.runbook.status] = (counts[row.runbook.status] ?? 0) + 1;
  const incompleteEvidence = rows.filter(({ row }) => hasIncompleteSources(row)).length;
  const analysesUnavailable = rows.filter(
    ({ event, analysis }) => event.analysisId !== null && analysis === undefined,
  ).length;
  const failed = (counts['EXECUTION-ERROR'] ?? 0) + (counts['CONFIG-ERROR'] ?? 0);
  const errors = distinctErrors(rows);
  return {
    ...pair,
    status: 'CHECKED',
    events,
    checked: rows.length,
    counts,
    incompleteEvidence,
    analysesUnavailable,
    complete: failed === 0 && incompleteEvidence === 0 && analysesUnavailable === 0,
    ...(errors.length === 0 ? {} : { errors }),
    misses: rows.filter(({ row }) => isMiss(row)).map(missSummary),
  };
}

function distinctErrors(rows: ReadonlyArray<RecordedOccurrence>): string[] {
  const errors = new Set<string>();
  for (const { row } of rows) {
    const error = row.runbook.error;
    if (error !== undefined && error !== '') errors.add(error.slice(0, MAX_ERROR_LENGTH));
  }
  return [...errors].slice(0, MAX_ERRORS);
}

function hasIncompleteSources(row: RtaCheckRow): boolean {
  const sources = row.runbook.incompleteSources;
  if (sources === undefined) return false;
  if (typeof sources === 'number') return sources > 0;
  return Object.values(sources).some((count) => count > 0);
}

function isMiss(row: RtaCheckRow): boolean {
  return row.runbook.status === 'MISS' || row.runbook.status === 'INCONCLUSIVE' || row.comparison.status === 'CONFLICT';
}

function missSummary({ event, row, analysis }: RecordedOccurrence): Record<string, unknown> {
  return {
    event: event.id,
    firedAt: event.firedAt,
    env: event.environment.name,
    v1: row.runbook.status,
    v2: row.comparison.status,
    codes: row.runbook.matchedKnownErrorCodes,
    ...(analysis === undefined
      ? {}
      : {
          finalActions: analysis.finalActions.map((action) => action.name),
          notes: (analysis.conclusionNotes ?? '').slice(0, NOTES),
        }),
  };
}

function safeName(value: string): string {
  return value.replace(/[^\w.-]+/g, '_');
}

/**
 * Alarm names of the runbook of a run: those of the runbook `scaffold` registered, otherwise those of the catalog.
 *
 * @param dir - The run folder
 * @returns The alarm names to look up in Watchtower
 * @throws Error when the run has no registered runbook
 */
async function runbookAlarmNames(dir: string): Promise<ReadonlyArray<string>> {
  if (await RunStore.has(dir, 'scaffold.json')) {
    return (await RunStore.readJson<ScaffoldRecord>(dir, 'scaffold.json')).aliases;
  }
  const code = await RunStore.readJson<CodeModel>(dir, 'code.json');
  if (code.status !== 'registered') throw new Error('The catalog has no runbook for this alarm: rta needs one');
  return code.alarmNames;
}
