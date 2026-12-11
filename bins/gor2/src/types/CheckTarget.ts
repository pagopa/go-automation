/** The runbook `check` verifies: its folder, relative to the repository, the alarm names it must resolve and, after `scaffold`, the values of the donor it must no longer hold. */
export interface CheckTarget {
  readonly key: string;
  readonly directory: string;
  readonly aliases: ReadonlyArray<string>;
  readonly donorValues: ReadonlyArray<string>;
}
