/** Adds text blocks after a node, after checking its current text. */
export interface InsertAfterOperation {
  readonly op: 'insert-after';
  readonly node: string;
  readonly expect: string;
  readonly text: string;
}
