import { GOConcurrencyPool } from '@pagopa/go-common/concurrency';

import { canonicalLogGroup } from '../dossier/resourceNames.js';
import type { AwsReader } from '../types/AwsReader.js';
import type { Dossier } from '../types/Dossier.js';
import type { ProfileLoaderFn } from '../types/ProfileLoaderFn.js';
import type { VerifyCheck } from '../types/VerifyCheck.js';
import type { VerifyResourceKind } from '../types/VerifyResourceKind.js';
import type { VerifyStatus } from '../types/VerifyStatus.js';
import { AwsReadError } from './AwsReadError.js';

const CONCURRENCY = 4;

type ProbeFn = ProfileLoaderFn<VerifyStatus>;

/**
 * Checks on AWS that the resources the source names exist: the alarm (metric or composite), every log group by its
 * canonical name, every Lambda and every API. A resource is searched with every profile: it is `FOUND` when one finds
 * it, `ABSENT` only when every search succeeded without finding it, `DENIED` when it was not found and some profile
 * was refused, `ERROR` otherwise.
 *
 * @param dossier - The source, normalized
 * @param reader - The AWS CLI reader
 * @param profiles - Profiles to search with
 * @param region - Region to search in
 * @param logGroups - Whether to search the log groups of the source too
 * @returns One check per resource
 */
export async function verifyAws(
  dossier: Dossier,
  reader: AwsReader,
  profiles: ReadonlyArray<string>,
  region: string,
  logGroups = true,
): Promise<ReadonlyArray<VerifyCheck>> {
  if (profiles.length === 0) throw new Error('verify-aws needs --aws-profiles');
  const apiNames = memoByProfile(async (profile) => restAndHttpApiNames(reader, profile, region));
  const targets: { readonly kind: VerifyResourceKind; readonly name: string; readonly probe: ProbeFn }[] = [
    {
      kind: 'alarm',
      name: dossier.alarm.name,
      probe: async (profile) => alarmStatus(reader, dossier.alarm.name, profile, region),
    },
    ...unique(logGroups ? dossier.resources.logGroups.map(canonicalLogGroup) : []).map((name) => ({
      kind: 'logGroup' as const,
      name,
      probe: async (profile: string) => logGroupStatus(reader, name, profile, region),
    })),
    ...unique(dossier.resources.lambdas).map((name) => ({
      kind: 'lambda' as const,
      name,
      probe: async (profile: string) => lambdaStatus(reader, name, profile, region),
    })),
    ...unique(dossier.resources.apis).map((name) => ({
      kind: 'api' as const,
      name,
      probe: async (profile: string) => ((await apiNames(profile)).has(name) ? 'FOUND' : 'ABSENT'),
    })),
  ];
  const checks: VerifyCheck[] = new Array<VerifyCheck>(targets.length);
  await new GOConcurrencyPool(CONCURRENCY).runEach(targets, async (target, index) => {
    checks[index] = { kind: target.kind, name: target.name, ...(await acrossProfiles(target.probe, profiles)) };
  });
  return checks;
}

async function acrossProfiles(
  probe: ProbeFn,
  profiles: ReadonlyArray<string>,
): Promise<{ readonly status: VerifyStatus; readonly profile?: string; readonly detail?: string }> {
  const outcomes: { readonly status: VerifyStatus; readonly detail?: string }[] = [];
  for (const profile of profiles) {
    try {
      const status = await probe(profile);
      if (status === 'FOUND') return { status, profile };
      outcomes.push({ status });
    } catch (error: unknown) {
      const kind = error instanceof AwsReadError ? error.kind : 'ERROR';
      outcomes.push({
        status: kind === 'DENIED' ? 'DENIED' : 'ERROR',
        detail: error instanceof Error ? error.message : String(error),
      });
    }
  }
  if (outcomes.every((outcome) => outcome.status === 'ABSENT')) return { status: 'ABSENT' };
  const failure =
    outcomes.find((outcome) => outcome.status === 'DENIED') ?? outcomes.find((outcome) => outcome.status === 'ERROR');
  return { status: failure?.status ?? 'ERROR', ...(failure?.detail === undefined ? {} : { detail: failure.detail }) };
}

async function alarmStatus(reader: AwsReader, name: string, profile: string, region: string): Promise<VerifyStatus> {
  const result = (await reader.read(
    'cloudwatch',
    'describe-alarms',
    ['--alarm-names', name, '--alarm-types', 'MetricAlarm', 'CompositeAlarm'],
    profile,
    region,
  )) as { readonly MetricAlarms?: ReadonlyArray<unknown>; readonly CompositeAlarms?: ReadonlyArray<unknown> };
  return (result.MetricAlarms?.length ?? 0) + (result.CompositeAlarms?.length ?? 0) > 0 ? 'FOUND' : 'ABSENT';
}

/**
 * Searches one log group by its exact name.
 *
 * @param reader - The AWS CLI reader
 * @param name - Exact log group name
 * @param profile - Profile to search with
 * @param region - Region to search in
 * @returns `FOUND` or `ABSENT`
 */
export async function logGroupStatus(
  reader: AwsReader,
  name: string,
  profile: string,
  region: string,
): Promise<VerifyStatus> {
  const result = (await reader.read(
    'logs',
    'describe-log-groups',
    ['--log-group-name-prefix', name],
    profile,
    region,
  )) as {
    readonly logGroups?: ReadonlyArray<{ readonly logGroupName?: string }>;
  };
  return result.logGroups?.some((group) => group.logGroupName === name) === true ? 'FOUND' : 'ABSENT';
}

async function lambdaStatus(reader: AwsReader, name: string, profile: string, region: string): Promise<VerifyStatus> {
  try {
    await reader.read('lambda', 'get-function-configuration', ['--function-name', name], profile, region);
    return 'FOUND';
  } catch (error: unknown) {
    if (error instanceof AwsReadError && error.kind === 'NOT_FOUND') return 'ABSENT';
    throw error;
  }
}

async function restAndHttpApiNames(reader: AwsReader, profile: string, region: string): Promise<ReadonlySet<string>> {
  const [rest, http] = (await Promise.all([
    reader.read('apigateway', 'get-rest-apis', [], profile, region),
    reader.read('apigatewayv2', 'get-apis', [], profile, region),
  ])) as [
    { readonly items?: ReadonlyArray<{ readonly name?: string }> },
    { readonly Items?: ReadonlyArray<{ readonly Name?: string }> },
  ];
  return new Set([
    ...(rest.items ?? []).flatMap((api) => api.name ?? []),
    ...(http.Items ?? []).flatMap((api) => api.Name ?? []),
  ]);
}

function memoByProfile<T>(load: ProfileLoaderFn<T>): ProfileLoaderFn<T> {
  const loaded = new Map<string, Promise<T>>();
  return async (profile) => {
    const existing = loaded.get(profile);
    if (existing !== undefined) return existing;
    const promise = load(profile);
    loaded.set(profile, promise);
    return promise;
  };
}

function unique(values: ReadonlyArray<string>): string[] {
  return [...new Set(values)];
}
