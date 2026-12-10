/** A table of the page, as text. */
export interface StorageTable {
  readonly id?: string;
  readonly section?: string;
  readonly headers: ReadonlyArray<string>;
  readonly rows: ReadonlyArray<ReadonlyArray<string>>;
}
