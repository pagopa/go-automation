import type { AccountLogGroup } from './AccountLogGroup.js';
import type { AwsAccountSelection } from './AwsAccountSelection.js';

/**
 * A log group a step reads, as the step declares it: a log group with its account, or a name read with the
 * account selection of the step (`selection`), or a bare name read in the account of the execution.
 */
export interface LogTarget {
  readonly logGroup: string | AccountLogGroup;
  readonly selection?: AwsAccountSelection;
}
