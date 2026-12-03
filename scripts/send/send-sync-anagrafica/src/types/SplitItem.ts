/** A wire-form item split into its key and the attributes a merge would set. */
export interface SplitItem {
  readonly key: Record<string, unknown>;
  readonly attributes: Record<string, unknown>;
}
