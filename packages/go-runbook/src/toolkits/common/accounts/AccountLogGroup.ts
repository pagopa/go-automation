import type { AwsLogicalAccount } from './AwsLogicalAccount.js';

/**
 * A log group and the logical account it lives in: one value for every environment, or one per environment. A value
 * per environment lists the environments in which the log group exists; any other environment is not supported.
 */
export interface AccountLogGroup {
  readonly account: AwsLogicalAccount | Readonly<Record<string, AwsLogicalAccount>>;
  readonly name: string | Readonly<Record<string, string>>;
}
