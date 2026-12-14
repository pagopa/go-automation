/** A known error of a catalog runbook. */
export interface CodeKnownError {
  readonly code: string;
  readonly title: string;
  readonly resolution?: string;
}
