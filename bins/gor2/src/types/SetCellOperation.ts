/** Rewrites a table cell, after checking its current text. */
export interface SetCellOperation {
  readonly op: 'set-cell';
  readonly table: string;
  readonly row: number;
  readonly column: string | number;
  readonly expect: string;
  readonly text: string;
}
