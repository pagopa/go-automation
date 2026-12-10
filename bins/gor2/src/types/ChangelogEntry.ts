/** One row of the changelog of a runbook. */
export interface ChangelogEntry {
  readonly date: string;
  readonly author: string;
  readonly description: string;
}
