/** A log group `verify-aws` will search: its name in one environment, in the account the directory gives. */
export interface PlannedLogGroupRead {
  readonly kind: 'logGroup';
  readonly name: string;
  readonly environment: string;
  readonly account: string;
  readonly accountId: string;
}
