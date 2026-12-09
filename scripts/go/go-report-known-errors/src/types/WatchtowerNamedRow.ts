/**
 * An alarm or a runbook of Watchtower, as their lists answer them: what the report reads of them.
 */
export interface WatchtowerNamedRow {
  readonly productId: string;
  readonly name: string;
  /** Set on an archived alarm, which Watchtower does not link to a known error. */
  readonly archivedAt?: string | null;
}
