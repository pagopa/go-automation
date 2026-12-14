import type { AccountLogGroup } from '../../toolkits/common/accounts/AccountLogGroup.js';
import { resolveAccountLogGroup } from '../../toolkits/common/accounts/accountLogGroups.js';

/**
 * Physical name of a log group in an environment, as the fake reader of a test receives it.
 *
 * @param logGroup - A log group of a runbook
 * @param environment - Environment of the test execution
 * @returns The name
 * @throws Error when the log group does not list the environment
 */
export function logGroupIn(logGroup: string | AccountLogGroup, environment = 'prod'): string {
  if (typeof logGroup === 'string') return logGroup;
  const resolved = resolveAccountLogGroup(logGroup, environment);
  if (resolved === undefined) throw new Error(`log group without a name in ${environment}`);
  return resolved.name;
}
