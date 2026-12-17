import { GOConcurrencyPool } from '@pagopa/go-common/concurrency';

import { alarmEnvironment, genericAlarmName } from '../alarms/alarmNames.js';
import { canonicalLogGroup } from '../dossier/resourceNames.js';
import type { AwsReader } from '../types/AwsReader.js';
import type { Dossier } from '../types/Dossier.js';
import type { ProfileLoaderFn } from '../types/ProfileLoaderFn.js';
import type { VerifyCheck } from '../types/VerifyCheck.js';
import type { VerifyResourceKind } from '../types/VerifyResourceKind.js';
import type { VerifyStatus } from '../types/VerifyStatus.js';
import { AwsReadError } from './AwsReadError.js';

const CONCURRENCY = 4;
/** How the sources write a log group that exists once per environment. */
const ENVIRONMENT_PLACEHOLDER = /<env>/gi;
const INTEROP_ENVIRONMENTS = ['prod', 'att', 'test'];

type ProbeFn = ProfileLoaderFn<VerifyStatus>;

/**
 * Checks on AWS that the resources the source names exist: every alarm of the runbook (metric or composite), every log
 * group by its canonical name, every Lambda and every API. Without a runbook in the code the alarms are the one the
 * source names and its siblings of the other environments. A resource is searched with every profile: it is `FOUND` when one finds
 * it, `ABSENT` only when every search succeeded without finding it, `DENIED` when it was not found and some profile
 * was refused, `ERROR` otherwise.
 *
 * @param dossier - The source, normalized
 * @param reader - The AWS CLI reader
 * @param profiles - Profiles to search with
 * @param region - Region to search in
 * @param options - `alarmNames`: the alarm names of the runbook; `logGroups`: whether to search the log groups of the
 *   source too, true by default
 * @returns One check per resource
 */
export async function verifyAws(
  dossier: Dossier,
  reader: AwsReader,
  profiles: ReadonlyArray<string>,
  region: string,
  options: { readonly alarmNames?: ReadonlyArray<string>; readonly logGroups?: boolean } = {},
): Promise<ReadonlyArray<VerifyCheck>> {
  if (profiles.length === 0) throw new Error('verify-aws needs --aws-profiles');
  const apiNames = memoByProfile(async (profile) => restAndHttpApiNames(reader, profile, region));
  const { alarmNames = [], logGroups = true } = options;
  const { alarms, failures } =
    alarmNames.length > 0
      ? { alarms: alarmNames, failures: [] }
      : await siblingAlarms(dossier.alarm.name, reader, profiles, region);
  const named = unique(alarms.flatMap((name) => alarmEnvironment(name) ?? []));
  const environments = named.length > 0 ? named : INTEROP_ENVIRONMENTS;
  const targets: { readonly kind: VerifyResourceKind; readonly name: string; readonly probe: ProbeFn }[] = [
    ...unique(alarms).map((name) => ({
      kind: 'alarm' as const,
      name,
      probe: async (profile: string) => alarmStatus(reader, name, profile, region),
    })),
    ...unique(logGroups ? dossier.resources.logGroups.flatMap((name) => perEnvironment(name, environments)) : []).map(
      (name) => ({
        kind: 'logGroup' as const,
        name,
        probe: async (profile: string) => logGroupStatus(reader, name, profile, region),
      }),
    ),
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
    const environment = target.kind === 'alarm' ? alarmEnvironment(target.name) : undefined;
    checks[index] = {
      kind: target.kind,
      name: target.name,
      ...(environment === undefined ? {} : { environment }),
      ...(await acrossProfiles(target.probe, profiles)),
    };
  });
  return [...checks, ...failures];
}

/** A log group written with the `<env>` placeholder, once per environment; any other name as it is. */
function perEnvironment(name: string, environments: ReadonlyArray<string>): ReadonlyArray<string> {
  return unique(
    environments.map((environment) => canonicalLogGroup(name.replace(ENVIRONMENT_PLACEHOLDER, environment))),
  );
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
      outcomes.push(readFailure(error));
    }
  }
  if (outcomes.every((outcome) => outcome.status === 'ABSENT')) return { status: 'ABSENT' };
  const failure =
    outcomes.find((outcome) => outcome.status === 'DENIED') ?? outcomes.find((outcome) => outcome.status === 'ERROR');
  return { status: failure?.status ?? 'ERROR', ...(failure?.detail === undefined ? {} : { detail: failure.detail }) };
}

function readFailure(error: unknown): { readonly status: VerifyStatus; readonly detail: string } {
  return {
    status: error instanceof AwsReadError && error.kind === 'DENIED' ? 'DENIED' : 'ERROR',
    detail: error instanceof Error ? error.message : String(error),
  };
}

/**
 * The alarms AWS has for the name a source documents: that name and its siblings of the other environments. The name
 * itself stays when nothing matches. Each profile that cannot list the alarms is a failed check of its own, because the
 * alarms of its environment are unknown.
 */
async function siblingAlarms(
  name: string,
  reader: AwsReader,
  profiles: ReadonlyArray<string>,
  region: string,
): Promise<{ readonly alarms: ReadonlyArray<string>; readonly failures: ReadonlyArray<VerifyCheck> }> {
  const generic = genericAlarmName(name);
  const listed = await Promise.allSettled(profiles.map(async (profile) => listAlarms(reader, [], profile, region)));
  const siblings = listed
    .flatMap((result) => (result.status === 'fulfilled' ? result.value : []))
    .filter((candidate) => genericAlarmName(candidate) === generic)
    .sort();
  const failures = listed.flatMap((result, index): ReadonlyArray<VerifyCheck> => {
    const profile = profiles[index];
    if (result.status === 'fulfilled' || profile === undefined) return [];
    const { status, detail } = readFailure(result.reason);
    return [{ kind: 'alarm', name, status, profile, detail: `Alarm search by environment failed: ${detail}` }];
  });
  return { alarms: siblings.length > 0 ? siblings : [name], failures };
}

async function alarmStatus(reader: AwsReader, name: string, profile: string, region: string): Promise<VerifyStatus> {
  return (await listAlarms(reader, ['--alarm-names', name], profile, region)).length > 0 ? 'FOUND' : 'ABSENT';
}

async function listAlarms(
  reader: AwsReader,
  filter: ReadonlyArray<string>,
  profile: string,
  region: string,
): Promise<ReadonlyArray<string>> {
  const result = (await reader.read(
    'cloudwatch',
    'describe-alarms',
    [...filter, '--alarm-types', 'MetricAlarm', 'CompositeAlarm'],
    profile,
    region,
  )) as {
    readonly MetricAlarms?: ReadonlyArray<{ readonly AlarmName?: string }>;
    readonly CompositeAlarms?: ReadonlyArray<{ readonly AlarmName?: string }>;
  };
  return [...(result.MetricAlarms ?? []), ...(result.CompositeAlarms ?? [])].flatMap((alarm) => alarm.AlarmName ?? []);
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
