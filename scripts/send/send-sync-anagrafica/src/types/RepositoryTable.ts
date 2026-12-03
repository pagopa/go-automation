/** Where a table's declared items came from, and what they are. */
export interface RepositoryTable {
  /** Path the items were read from. */
  readonly source: string;

  /** One item per non-empty line, in wire form. */
  readonly items: ReadonlyArray<Record<string, unknown>>;
}
