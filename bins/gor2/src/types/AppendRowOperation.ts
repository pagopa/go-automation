/** Adds a row at the end of a table, one text per column. */
export interface AppendRowOperation {
  readonly op: 'append-row';
  readonly table: string;
  readonly cells: ReadonlyArray<string>;
}
