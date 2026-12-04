/**
 * A code out of form, too long or repeated, in the YAML runbooks or in Watchtower, or a YAML runbook the report could
 * not read whole.
 */
export interface KnownErrorFormIssue {
  readonly source: 'yaml' | 'watchtower';
  /** Absent for an issue of the whole runbook. */
  readonly code: string | undefined;
  readonly runbook: string | undefined;
  readonly reason: string;
}
