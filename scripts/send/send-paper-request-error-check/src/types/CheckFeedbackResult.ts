import type { FeedbackMatch } from './FeedbackMatch.js';

/**
 * Risultati dell'elaborazione per la verifica dei feedback da requestId
 */
export interface CheckFeedbackResult {
  readonly totalChecked: number;
  readonly foundCount: number;
  readonly notFoundCount: number;
  readonly failedCount: number;
  readonly foundRequestIds: ReadonlyArray<FeedbackMatch>;
  readonly notFoundRequestIds: ReadonlyArray<string>;
  readonly failedRequestIds: ReadonlyArray<string>;
}
