/** How the logical accounts of a runbook are reached, as the scripts take it (`aws.account.*`). */
export interface AccountOptions {
  readonly directory: ReadonlyArray<string>;
  readonly binding?: string;
  readonly permissionSets: ReadonlyArray<string>;
}
