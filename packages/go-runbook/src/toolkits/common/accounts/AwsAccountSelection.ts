import type { AccountLogGroup } from './AccountLogGroup.js';
import type { AwsLogicalAccount } from './AwsLogicalAccount.js';

/**
 * The logical accounts a step reads, and how an execution narrows them.
 * Holds no account id, environment-specific data or credentials.
 */
export interface AwsAccountSelection {
  /** Name of the reader in error messages. */
  readonly subject: string;
  /** Logical accounts, in reading and tagging order. */
  readonly accounts: ReadonlyArray<AwsLogicalAccount>;
  /**
   * - `every-account`: every logical account, in the execution environment;
   * - `occurrence-account`: only the logical account of the occurrence (all of them without an occurrence).
   */
  readonly scope: 'every-account' | 'occurrence-account' | 'environment';
  /** Environments in which the step may read; absent means every environment. */
  readonly environments?: ReadonlyArray<string>;
  readonly logGroups?: ReadonlyArray<AccountLogGroup>;
}
