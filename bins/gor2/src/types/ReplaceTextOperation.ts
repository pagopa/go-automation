/** Replaces one exact occurrence of a text inside a node. */
export interface ReplaceTextOperation {
  readonly op: 'replace';
  readonly node: string;
  readonly find: string;
  readonly replace: string;
  readonly occurrence?: number;
}
