import type { AWSAccountDirectoryEntry } from '@pagopa/go-aws/profiles';
import { GOConcurrencyPool } from '@pagopa/go-common/concurrency';
import type { LogTarget } from '@pagopa/go-runbook/toolkits/common';

import type { AwsReader } from '../types/AwsReader.js';
import type { PlannedLogGroupRead } from '../types/PlannedLogGroupRead.js';
import type { RunbookRuntime } from '../types/RunbookRuntime.js';
import type { VerifyCheck } from '../types/VerifyCheck.js';
import { AwsReadError } from './AwsReadError.js';
import { logGroupStatus } from './verifyAws.js';

const CONCURRENCY = 4;
const ENVIRONMENTS: ReadonlyArray<string> = ['prod', 'uat'];

/**
 * Checks on AWS the log groups a runbook declares, environment by environment: each name the runbook would read, in
 * the account the directory gives, with the profile whose identity is that account. Before reading it applies the
 * rules of the engine; a runbook is expected in prod and UAT unless its readers declare a narrower set (SPID Hub), and
 * an environment outside that set is not applicable.
 *
 * @param runtime - The loaded runbook runtime
 * @param targets - The log groups the steps of the runbook declare
 * @param access - Account directory, reader, profiles and region
 * @returns One check per log group, environment and account
 */
export async function verifyRunbookLogGroups(
  runtime: Pick<RunbookRuntime, 'common'>,
  targets: ReadonlyArray<LogTarget>,
  access: {
    readonly directory: ReadonlyArray<AWSAccountDirectoryEntry>;
    readonly reader: AwsReader;
    readonly profiles: ReadonlyArray<string>;
    readonly region: string;
  },
): Promise<ReadonlyArray<VerifyCheck>> {
  const expected = expectedEnvironments(targets);
  const planned = ENVIRONMENTS.flatMap((environment) =>
    targets.flatMap((target) => planChecks(runtime, target, environment, expected.includes(environment), access)),
  );
  const { profiles, unreadable } = await profilesByAccount(access.reader, access.profiles, access.region);
  const checks: VerifyCheck[] = new Array<VerifyCheck>(planned.length);
  await new GOConcurrencyPool(CONCURRENCY).runEach(planned, async (check, index) => {
    checks[index] = await probe(check, profiles, unreadable, access);
  });
  return checks;
}

/** The environments every reader with an explicit selection accepts; prod and UAT when none narrows them. */
function expectedEnvironments(targets: ReadonlyArray<LogTarget>): ReadonlyArray<string> {
  return targets.reduce<ReadonlyArray<string>>((environments, { logGroup, selection }) => {
    const declared = typeof logGroup === 'string' ? selection?.environments : undefined;
    return declared === undefined ? environments : environments.filter((name) => declared.includes(name));
  }, ENVIRONMENTS);
}

function planChecks(
  { common }: Pick<RunbookRuntime, 'common'>,
  target: LogTarget,
  environment: string,
  applicable: boolean,
  access: { readonly directory: ReadonlyArray<AWSAccountDirectoryEntry>; readonly region: string },
): ReadonlyArray<VerifyCheck | PlannedLogGroupRead> {
  const { logGroup, selection } = target;
  const label = typeof logGroup === 'string' ? logGroup : common.describeAccountLogGroup(logGroup);
  const base = { kind: 'logGroup' as const, environment };
  if (!applicable) return [{ ...base, name: label, status: 'NOT_APPLICABLE' }];
  const port = new common.InMemoryAwsAccountsPort({ directory: access.directory, region: access.region, environment });
  try {
    if (typeof logGroup === 'string') {
      if (selection === undefined) {
        return [{ ...base, name: label, status: 'INVALID', detail: 'A SEND log group without its AWS account' }];
      }
      return common
        .selectAwsAccounts(port, selection)
        .map(({ account, accountId }) => ({ ...base, name: logGroup, account, accountId }));
    }
    const resolved = common.resolveAccountLogGroup(logGroup, environment);
    const declared = common.accountSelectionOf(label, [logGroup]);
    if (resolved === undefined || declared === undefined) {
      return [
        {
          ...base,
          name: label,
          status: 'INVALID',
          detail: `No name for ${environment}: the runbook refuses to run there`,
        },
      ];
    }
    return common
      .selectAwsAccounts(port, declared)
      .map(({ account, accountId }) => ({ ...base, name: resolved.name, account, accountId }));
  } catch (error: unknown) {
    if (!common.isAwsAccountError(error)) throw error;
    return [{ ...base, name: label, status: 'INVALID', detail: `${error.code}: ${error.message}` }];
  }
}

/** Searches a planned read with the profile of its account; a check already decided stays as it is. */
async function probe(
  planned: VerifyCheck | PlannedLogGroupRead,
  profiles: ReadonlyMap<string, string>,
  unreadable: ReadonlyArray<string>,
  access: { readonly reader: AwsReader; readonly region: string },
): Promise<VerifyCheck> {
  if (!('accountId' in planned)) return planned;
  const { accountId, ...rest } = planned;
  const profile = profiles.get(accountId);
  if (profile === undefined) {
    const failures = unreadable.length === 0 ? '' : `; profiles not readable: ${unreadable.join(', ')}`;
    return { ...rest, status: 'NO_PROFILE', detail: `No profile of --aws-profiles is account ${accountId}${failures}` };
  }
  try {
    return { ...rest, profile, status: await logGroupStatus(access.reader, rest.name, profile, access.region) };
  } catch (error: unknown) {
    return {
      ...rest,
      profile,
      status: error instanceof AwsReadError && error.kind === 'DENIED' ? 'DENIED' : 'ERROR',
      detail: error instanceof Error ? error.message : String(error),
    };
  }
}

/** The first profile of each account, by the identity STS gives, and the profiles that could not be read. */
async function profilesByAccount(
  reader: AwsReader,
  names: ReadonlyArray<string>,
  region: string,
): Promise<{ readonly profiles: ReadonlyMap<string, string>; readonly unreadable: ReadonlyArray<string> }> {
  const profiles = new Map<string, string>();
  const unreadable: string[] = [];
  for (const profile of names) {
    try {
      const identity = (await reader.read('sts', 'get-caller-identity', [], profile, region)) as {
        readonly Account?: string;
      };
      if (identity.Account !== undefined && !profiles.has(identity.Account)) profiles.set(identity.Account, profile);
    } catch (error: unknown) {
      unreadable.push(`${profile} (${error instanceof Error ? error.message : String(error)})`);
    }
  }
  return { profiles, unreadable };
}
