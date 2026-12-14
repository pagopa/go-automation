import type { AwsLogicalAccount } from './AwsLogicalAccount.js';

/** A log group resolved in one environment: its logical account and its name there. */
export interface ResolvedAccountLogGroup {
  readonly account: AwsLogicalAccount;
  readonly name: string;
}
