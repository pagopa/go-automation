/** What writing one row did. */
export type ExtendStatus =
  /** The TTL was moved. */
  | 'extended'
  /** The row's TTL was not the one that was read, so nothing was written. */
  | 'moved'
  /** The write was refused. */
  | 'failed';
