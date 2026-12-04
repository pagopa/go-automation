import type { ExtendStatus } from './ExtendStatus.js';

/** The outcome of extending one row. */
export interface ExtendOutcome {
  /** The row's request id. */
  readonly requestId: string;

  /** The row's address type. */
  readonly addressType: string;

  /** Verdict. */
  readonly status: ExtendStatus;

  /** The TTL the row carried, in epoch seconds. */
  readonly from: number;

  /** The TTL the write aimed at, in epoch seconds. */
  readonly to: number;

  /** Why it did not happen, when it did not. */
  readonly detail?: string;
}
