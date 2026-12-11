/**
 * RequestId con il relativo evento di feedback trovato in pn-Timelines
 */
export interface FeedbackMatch {
  readonly requestId: string;
  readonly event: Record<string, unknown>;
}
