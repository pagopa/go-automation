import { createHash } from 'node:crypto';
import * as path from 'node:path';

import { AWS_REGION, parseAwsProfileEntries } from '@pagopa/go-aws';
import { parseAwsAccountDirectory } from '@pagopa/go-aws/profiles';
import { AWSProvider } from '@pagopa/go-aws/all';
import { GOBinaryFileImporter } from '@pagopa/go-common/importers';
import type { LogTarget } from '@pagopa/go-runbook/toolkits/common';

import { runAlarmNames } from '../alarms/runAlarmNames.js';
import { albErrors } from '../aws/albErrors.js';
import { AwsCliReader } from '../aws/AwsCliReader.js';
import { queryCompleteness, queryWindow } from '../aws/logsQuery.js';
import { verifyAws } from '../aws/verifyAws.js';
import { verifyRunbookLogGroups } from '../aws/verifyRunbookLogGroups.js';
import { loadRuntime } from '../rta/loadRuntime.js';
import { RunStore } from '../run/RunStore.js';
import type { AccountOptions } from '../types/AccountOptions.js';
import type { AwsOptions } from '../types/AwsOptions.js';
import type { CodeModel } from '../types/CodeModel.js';
import type { Dossier } from '../types/Dossier.js';
import type { RunbookRuntime } from '../types/RunbookRuntime.js';
import type { ScaffoldRecord } from '../types/ScaffoldRecord.js';

/**
 * Reads `--aws-profiles` (comma separated, as the scripts take it) and `--region`.
 *
 * @param profiles - The value of `--aws-profiles`
 * @param region - The value of `--region`
 * @returns The options; the region defaults to the one of the platform
 * @throws Error when no profile is given
 */
export function awsOptions(profiles: string | undefined, region: string | undefined): AwsOptions {
  const entries = (profiles ?? '')
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry !== '');
  const { profileNames, fallbacksByProfile } = parseAwsProfileEntries(entries);
  if (profileNames.length === 0) throw new Error('Pass --aws-profiles');
  return {
    profiles: profileNames,
    region: region ?? AWS_REGION,
    ...(fallbacksByProfile.size === 0 ? {} : { logFallbacksByProfile: fallbacksByProfile }),
  };
}

/**
 * `verify-aws`: checks the resources the source names and prints the counts and every check that is not `FOUND`. When
 * the runbook is in the code, the alarms are those it answers to, one per environment for INTEROP. For a registered
 * SEND runbook (the key of `scaffold.json`, then of `code.json`) the log groups come from the runbook too, read per
 * environment in their own account; otherwise from the source, as names searched with every profile.
 *
 * @param dir - The run folder
 * @param options - Profiles and region
 * @param accounts - The account directory, needed by a SEND runbook
 * @returns The result printed on stdout
 */
export async function verifyAwsCommand(
  dir: string,
  options: AwsOptions,
  accounts: AccountOptions,
): Promise<Record<string, unknown>> {
  const dossier = await RunStore.readJson<Dossier>(dir, 'dossier.json');
  const alarmNames = await runAlarmNames(dir);
  const reader = new AwsCliReader();
  const runbook = await sendRunbookLogTargets(dir);
  if (runbook !== undefined && accounts.directory.length === 0) {
    throw new Error(
      'A SEND runbook needs the account directory: pass --aws-account-directory or AWS_ACCOUNT_DIRECTORY',
    );
  }
  const [sourceChecks, runbookChecks] = await Promise.all([
    verifyAws(dossier, reader, options.profiles, options.region, { alarmNames, logGroups: runbook === undefined }),
    runbook === undefined
      ? []
      : verifyRunbookLogGroups(runbook.runtime, runbook.targets, {
          directory: parseAwsAccountDirectory(accounts.directory),
          reader,
          profiles: options.profiles,
          region: options.region,
        }),
  ]);
  const checks = [...sourceChecks, ...runbookChecks];
  await RunStore.writeJson(dir, 'verify-aws.json', checks);
  const counts: Record<string, number> = {};
  for (const check of checks) counts[check.status] = (counts[check.status] ?? 0) + 1;
  const problems = checks.filter((check) => check.status !== 'FOUND' && check.status !== 'NOT_APPLICABLE');
  return {
    ok: problems.length === 0,
    complete: checks.every((check) => check.status !== 'NO_PROFILE'),
    logGroupsFrom: runbook === undefined ? 'source (no registered SEND runbook)' : `runbook ${runbook.key}`,
    region: options.region,
    counts,
    problems,
    file: 'verify-aws.json',
  };
}

/** The log groups of the registered SEND runbook of the run, from the built runbook; nothing for other runs. */
async function sendRunbookLogTargets(dir: string): Promise<
  | {
      readonly key: string;
      readonly runtime: RunbookRuntime;
      readonly targets: ReadonlyArray<LogTarget>;
    }
  | undefined
> {
  const scaffold = (await RunStore.has(dir, 'scaffold.json'))
    ? await RunStore.readJson<ScaffoldRecord>(dir, 'scaffold.json')
    : undefined;
  const code = (await RunStore.has(dir, 'code.json'))
    ? await RunStore.readJson<CodeModel>(dir, 'code.json')
    : undefined;
  const key = scaffold?.key ?? (code?.status === 'registered' ? code.key : undefined);
  if (key === undefined) return undefined;
  const runtime = await loadRuntime();
  const resolved = runtime.inventory.RUNBOOK_CATALOG.resolveByKey(key);
  if (resolved === undefined) throw new Error(`The catalog has no runbook ${key}`);
  if (resolved.product !== runtime.common.RunbookProducts.SEND) return undefined;
  const seen = new Set<string>();
  const targets = runtime.engine.collectRunbookSteps(resolved.build()).flatMap((step): ReadonlyArray<LogTarget> => {
    // Safe: only operational steps and readers declare their log groups; the others have no such method.
    const declared = (step as { logTargets?(): ReadonlyArray<LogTarget> }).logTargets?.() ?? [];
    return declared.filter((target) => {
      const identity = JSON.stringify(target);
      if (seen.has(identity)) return false;
      seen.add(identity);
      return true;
    });
  });
  return { key, runtime, targets };
}

/**
 * `aws-read`: one allowlisted read with the AWS CLI, saved in the run.
 *
 * @param dir - The run folder
 * @param request - Service, operation, arguments as a JSON array, profile and region
 * @returns The result printed on stdout: the file and the top-level keys
 */
export async function awsReadCommand(
  dir: string,
  request: {
    readonly service: string;
    readonly operation: string;
    readonly args: string;
    readonly options: AwsOptions;
  },
): Promise<Record<string, unknown>> {
  const args: unknown = JSON.parse(request.args);
  if (!Array.isArray(args) || !args.every((arg): arg is string => typeof arg === 'string')) {
    throw new Error('--args must be a JSON array of strings');
  }
  const profile = singleProfile(request.options);
  const result = await new AwsCliReader().read(
    request.service,
    request.operation,
    args,
    profile,
    request.options.region,
  );
  const file = `aws/${request.service}-${request.operation}-${digest({ profile, region: request.options.region, args })}.json`;
  await RunStore.writeJson(dir, file, result);
  const keys = typeof result === 'object' && result !== null ? Object.keys(result) : [];
  return { ok: true, file, keys };
}

/**
 * `aws-query`: a Logs Insights query through go-aws, saved in the run with its completeness.
 *
 * @param dir - The run folder
 * @param request - Log groups, query text, window, profile and region
 * @returns The result printed on stdout
 */
export async function awsQueryCommand(
  dir: string,
  request: {
    readonly logGroups: ReadonlyArray<string>;
    readonly query: string;
    readonly start?: string;
    readonly end?: string;
    readonly options: AwsOptions;
  },
): Promise<Record<string, unknown>> {
  if (request.logGroups.length === 0 || request.query.trim() === '') throw new Error('Pass --log-group and --query');
  const window = queryWindow(request.start, request.end);
  const profile = singleProfile(request.options);
  const provider = new AWSProvider({ profiles: [profile], region: request.options.region });
  try {
    const result = await provider.services.cloudWatchLogs.queryWithStatistics(request.logGroups, request.query, window);
    const file = `aws/query-${digest({ profile, logGroups: request.logGroups, query: request.query, window })}.json`;
    await RunStore.writeJson(dir, file, result);
    const unreadPages = result.queryExecutions.some((execution) => execution.unreadPages !== undefined);
    return {
      ok: true,
      file,
      rows: result.rows.length,
      statistics: result.statistics,
      failedReads: result.failedReads?.length ?? 0,
      completeness: queryCompleteness(request.query, result.rows.length, result.statistics.recordsMatched, unreadPages),
    };
  } finally {
    provider.close();
  }
}

/**
 * `aws-object`: downloads one S3 object into the run, through go-aws.
 *
 * @param dir - The run folder
 * @param request - Bucket, key, profile and region
 * @returns The result printed on stdout
 */
export async function awsObjectCommand(
  dir: string,
  request: { readonly bucket: string; readonly key: string; readonly options: AwsOptions },
): Promise<Record<string, unknown>> {
  if (request.bucket === '' || request.key === '') throw new Error('Pass --bucket and --key');
  const profile = singleProfile(request.options);
  const file = `aws/object-${digest({ bucket: request.bucket, key: request.key, profile })}${path.extname(request.key) || '.bin'}`;
  const provider = new AWSProvider({ profiles: [profile], region: request.options.region });
  try {
    await provider.services.s3.downloadToFile(request.bucket, request.key, RunStore.fileIn(dir, file));
  } finally {
    provider.close();
  }
  return { ok: true, file };
}

/**
 * `alb-errors`: summarizes the errors of an ALB log downloaded into the run.
 *
 * @param dir - The run folder
 * @param request - File of the run, minimum status, rows kept
 * @returns The result printed on stdout
 */
export async function albErrorsCommand(
  dir: string,
  request: { readonly file: string; readonly minimumStatus: number; readonly maxRows: number },
): Promise<Record<string, unknown>> {
  const content = await new GOBinaryFileImporter({
    inputPath: RunStore.fileIn(dir, request.file),
    confineTo: dir,
  }).import();
  if (content === undefined) throw new Error(`Missing ${request.file}`);
  const summary = albErrors(content, request.file.endsWith('.gz'), request.minimumStatus, request.maxRows);
  const file = `aws/alb-errors-${digest(request)}.json`;
  await RunStore.writeJson(dir, file, summary);
  return { ok: true, file, matches: summary.matches, statuses: summary.statuses, rows: summary.rows.slice(0, 5) };
}

function singleProfile(options: AwsOptions): string {
  const [profile, ...rest] = options.profiles;
  if (profile === undefined || rest.length > 0) throw new Error('This command reads with exactly one profile');
  return profile;
}

function digest(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 12);
}
