/** Removes a node, after checking its current text: a declared removal, exempt from the structure checks. */
export interface RemoveNodeOperation {
  readonly op: 'remove-node';
  readonly node: string;
  readonly expect: string;
}
