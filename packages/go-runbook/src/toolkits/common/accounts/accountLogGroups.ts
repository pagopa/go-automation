import type { AccountLogGroup } from './AccountLogGroup.js';
import { AWS_ACCOUNT_ENVIRONMENT_PARAM } from './AWS_ACCOUNT_ENVIRONMENT_PARAM.js';
import type { AwsAccountSelection } from './AwsAccountSelection.js';
import type { AwsLogicalAccount } from './AwsLogicalAccount.js';
import type { LogTarget } from './LogTarget.js';
import type { OperationalServiceName } from '../services/OperationalServiceName.js';
import type { ResolvedAccountLogGroup } from './ResolvedAccountLogGroup.js';

/**
 * @param logGroup - A log group of a step
 * @returns Whether the log group carries its logical account
 */
export function isAccountLogGroup(logGroup: string | AccountLogGroup): logGroup is AccountLogGroup {
  return typeof logGroup !== 'string';
}

/**
 * Environments a log group lists: `undefined` when both its account and its name hold in every environment.
 *
 * @param logGroup - Log group with its account
 * @returns The listed environments, sorted, or `undefined` for every environment
 * @throws Error when the account and the name list different environments
 */
export function supportedEnvironments(logGroup: AccountLogGroup): ReadonlyArray<string> | undefined {
  const accountEnvironments = typeof logGroup.account === 'string' ? undefined : Object.keys(logGroup.account).sort();
  const nameEnvironments = typeof logGroup.name === 'string' ? undefined : Object.keys(logGroup.name).sort();
  if (accountEnvironments === undefined) return nameEnvironments;
  if (nameEnvironments === undefined) return accountEnvironments;
  if (accountEnvironments.join(',') !== nameEnvironments.join(',')) {
    throw new Error(
      `Log group ${describeAccountLogGroup(logGroup)} lists environments ${accountEnvironments.join(', ')} for its account and ${nameEnvironments.join(', ')} for its name`,
    );
  }
  return accountEnvironments;
}

/**
 * The account and the name of a log group in one environment.
 *
 * @param logGroup - Log group with its account
 * @param environment - Environment of the execution
 * @returns The account and the name, or `undefined` when the log group does not list the environment
 *
 * @example
 * ```typescript
 * resolveAccountLogGroup({ account: core, name: { prod: 'a', uat: 'b' } }, 'uat'); // { account: core, name: 'b' }
 * ```
 */
export function resolveAccountLogGroup(
  logGroup: AccountLogGroup,
  environment: string,
): ResolvedAccountLogGroup | undefined {
  const account = typeof logGroup.account === 'string' ? logGroup.account : logGroup.account[environment];
  const name = typeof logGroup.name === 'string' ? logGroup.name : logGroup.name[environment];
  if (account === undefined || name === undefined) return undefined;
  return { account, name };
}

/**
 * Whether a value is a log group: a non-blank name, or a name with its account, each one value or one per environment.
 *
 * @param value - Value to check
 * @returns `true` for a log group
 */
export function isLogGroupValue(value: unknown): value is string | AccountLogGroup {
  if (typeof value === 'string') return value.trim() !== '';
  if (typeof value !== 'object' || value === null) return false;
  const { account, name } = value as Readonly<Record<string, unknown>>;
  return (
    isTextOrTextPerEnvironment(account) &&
    isTextOrTextPerEnvironment(name) &&
    !isBlankLogGroup(value as AccountLogGroup)
  );
}

/**
 * Whether a log group has no name: an empty bare name, or an empty name in an environment it lists.
 *
 * @param logGroup - A log group of a step
 * @returns `true` when a name is blank
 */
export function isBlankLogGroup(logGroup: string | AccountLogGroup): boolean {
  if (typeof logGroup === 'string') return logGroup.trim() === '';
  const names = typeof logGroup.name === 'string' ? [logGroup.name] : Object.values(logGroup.name);
  return names.length === 0 || names.some((name) => name.trim() === '');
}

/**
 * Every logical account a log group can live in, in declaration order.
 *
 * @param logGroup - Log group with its account
 * @returns The logical accounts, without duplicates
 */
export function possibleAccounts(logGroup: AccountLogGroup): ReadonlyArray<AwsLogicalAccount> {
  return typeof logGroup.account === 'string' ? [logGroup.account] : [...new Set(Object.values(logGroup.account))];
}

/**
 * Readable form of a log group, for messages and titles: the name, or the names per environment.
 *
 * @param logGroup - A log group of a step
 * @returns The description
 */
export function describeAccountLogGroup(logGroup: string | AccountLogGroup): string {
  if (typeof logGroup === 'string') return logGroup;
  if (typeof logGroup.name === 'string') return logGroup.name;
  return Object.entries(logGroup.name)
    .map(([environment, name]) => `${environment}: ${name}`)
    .join(', ');
}

/**
 * Name of a log group in the environment of an execution, for variables, titles and output: the name there, or the
 * readable form when the environment is not known or not listed.
 *
 * @param logGroup - A log group of a step
 * @param params - Parameters of the execution, with the environment the engine adds
 * @returns The name
 */
export function logGroupNameIn(logGroup: string | AccountLogGroup, params: ReadonlyMap<string, string>): string {
  if (typeof logGroup === 'string') return logGroup;
  const environment = params.get(AWS_ACCOUNT_ENVIRONMENT_PARAM);
  const resolved = environment === undefined ? undefined : resolveAccountLogGroup(logGroup, environment);
  return resolved?.name ?? describeAccountLogGroup(logGroup);
}

/**
 * Account selection of one read, `scope: 'environment'`: the log groups resolve in the environment of the execution,
 * and only their accounts there are prepared. A read of bare names has no selection.
 *
 * One read, one account: in every environment the log groups resolve to the same logical account, and bare names are
 * not mixed with log groups that carry their account.
 *
 * @param subject - Name of the reader in error messages
 * @param logGroups - Log groups of the read
 * @returns The selection, or `undefined` when every log group is a bare name
 * @throws Error when the read mixes bare names and accounts, or reads two accounts in one environment
 *
 * @example
 * ```typescript
 * const selection = accountSelectionOf('Service logs', [{ account: core, name: '/aws/ecs/pn-delivery' }]);
 * ```
 */
export function accountSelectionOf(
  subject: string,
  logGroups: ReadonlyArray<string | AccountLogGroup>,
): AwsAccountSelection | undefined {
  const withAccount = logGroups.filter(isAccountLogGroup);
  if (withAccount.length === 0) return undefined;
  if (withAccount.length !== logGroups.length) {
    throw new Error(`${subject} mixes log groups with and without their AWS account in one read`);
  }

  let environments: ReadonlyArray<string> | undefined;
  for (const logGroup of withAccount) {
    const listed = supportedEnvironments(logGroup);
    if (listed === undefined) continue;
    environments =
      environments === undefined ? listed : environments.filter((environment) => listed.includes(environment));
  }
  if (environments?.length === 0) {
    throw new Error(`${subject} reads log groups that list no common environment`);
  }
  for (const environment of environments ?? [undefined]) assertOneAccount(subject, withAccount, environment);

  const accounts = [...new Set(withAccount.flatMap(possibleAccounts))];
  return {
    subject,
    accounts,
    scope: 'environment',
    ...(environments === undefined ? {} : { environments }),
    logGroups: withAccount,
  };
}

/**
 * The account selections of one read, for `OperationalStep.accountSelections`: none for bare names.
 *
 * @param subject - Name of the reader in error messages
 * @param logGroups - Log groups of the read
 * @returns The selection of the read, or none
 */
export function accountSelectionsOf(
  subject: string,
  logGroups: ReadonlyArray<string | AccountLogGroup>,
): ReadonlyArray<AwsAccountSelection> {
  const selection = accountSelectionOf(subject, logGroups);
  return selection === undefined ? [] : [selection];
}

/**
 * The services of a log read: `cloudWatchLogs`, and `awsAccounts` when a log group carries its account.
 *
 * @param logGroups - Log groups of the read
 * @returns The required services
 */
export function logReadServices(
  logGroups: ReadonlyArray<string | AccountLogGroup>,
): ReadonlyArray<OperationalServiceName> {
  return logGroups.some(isAccountLogGroup) ? ['cloudWatchLogs', 'awsAccounts'] : ['cloudWatchLogs'];
}

/**
 * The log targets of a read: each log group with the selection of the read.
 *
 * @param subject - Name of the reader
 * @param logGroups - Log groups of the read
 * @returns One target per log group
 */
export function logTargetsOf(
  subject: string,
  logGroups: ReadonlyArray<string | AccountLogGroup>,
): ReadonlyArray<LogTarget> {
  const selection = accountSelectionOf(subject, logGroups);
  return logGroups.map((logGroup) => (selection === undefined ? { logGroup } : { logGroup, selection }));
}

/**
 * Checks that the log groups of a read resolve to one logical account in one environment.
 *
 * @param subject - Name of the reader
 * @param logGroups - Log groups with their account
 * @param environment - Environment, or `undefined` when every log group holds in every environment
 * @throws Error when the log groups resolve to two accounts
 */
function assertOneAccount(
  subject: string,
  logGroups: ReadonlyArray<AccountLogGroup>,
  environment: string | undefined,
): void {
  const accounts = new Set(
    logGroups.flatMap((logGroup) => {
      if (environment === undefined) return possibleAccounts(logGroup);
      const resolved = resolveAccountLogGroup(logGroup, environment);
      return resolved === undefined ? [] : [resolved.account];
    }),
  );
  if (accounts.size > 1) {
    throw new Error(
      `${subject} reads ${[...accounts].join(' and ')} in one read${environment === undefined ? '' : ` (${environment})`}`,
    );
  }
}

function isTextOrTextPerEnvironment(value: unknown): boolean {
  if (typeof value === 'string') return value.trim() !== '';
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const values = Object.values(value);
  return values.length > 0 && values.every((item) => typeof item === 'string' && item.trim() !== '');
}
