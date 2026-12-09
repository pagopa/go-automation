/** One item a sync would write. */
export interface SyncWrite {
  /** The item's key, joined in key-schema order. */
  readonly key: string;

  /** The item as the repository declares it, which is what gets written. */
  readonly item: Record<string, unknown>;

  /** Whether the table has no such item yet, or already has a different one. */
  readonly reason: 'create' | 'overwrite';

  /** The item as the table holds it now, which an overwrite replaces; undefined for a create. */
  readonly live?: Record<string, unknown>;

  /** Attributes the live item carries that this write would delete. */
  readonly droppedAttributes: ReadonlyArray<string>;
}
