/** What writing one table actually did. */
export interface TableSyncResult {
  /** Table name. */
  readonly table: string;

  /** Items the table accepted. */
  readonly written: number;

  /** Keys of the items that were not written. */
  readonly failed: ReadonlyArray<string>;

  /** Why the whole table failed, when it did. */
  readonly error?: string;
}
