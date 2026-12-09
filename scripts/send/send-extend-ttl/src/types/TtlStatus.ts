/** What the check concluded about one request id. */
export type TtlStatus =
  /** Due inside the window: this is what an extension would act on. */
  | 'to-extend'
  /** Expires after the window, so it is not this month's work. */
  | 'not-due'
  /** The TTL has already passed. */
  | 'expired'
  /** The table holds no row for this request id. */
  | 'not-found'
  /** The table could not be read for this request id. */
  | 'failed';
