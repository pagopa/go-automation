/** One item the two sides disagree about. */
export interface ItemDifference {
  /** The item's key, joined in key-schema order. */
  readonly key: string;

  /** The item as the table holds it, when it is there. */
  readonly live?: Record<string, unknown>;

  /** The item as the repository declares it, when it is there. */
  readonly repository?: Record<string, unknown>;
}
