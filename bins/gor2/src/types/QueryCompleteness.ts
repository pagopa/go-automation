/** Whether a Logs Insights result can be trusted as complete. */
export interface QueryCompleteness {
  readonly declaredLimit?: number;
  readonly aggregates: boolean;
  readonly potentiallyTruncated: boolean;
  readonly warning?: string;
}
