/** A tag of a Confluence storage document, with the offsets of its source text. */
export interface StorageNode {
  readonly tag: string;
  readonly attrs: Readonly<Record<string, string>>;
  readonly start: number;
  openEnd: number;
  closeStart: number;
  end: number;
  readonly children: StorageNode[];
  readonly parent?: StorageNode;
}
