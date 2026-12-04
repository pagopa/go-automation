/** One table's snapshot file. */
export interface TableSnapshot {
  /** Table name. */
  readonly table: string;

  /** Absolute path of the file. */
  readonly path: string;

  /** Items saved in it. */
  readonly items: number;
}
