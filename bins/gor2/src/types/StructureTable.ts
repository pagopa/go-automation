/** The structure of a table that an edit must keep. */
export interface StructureTable {
  readonly id?: string;
  readonly attrs: Readonly<Record<string, string>>;
  readonly columns: ReadonlyArray<unknown>;
  readonly headers: ReadonlyArray<string>;
  readonly numbering: ReadonlyArray<string>;
  readonly rows: number;
}
