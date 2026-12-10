/** A known case as a source documents it. */
export interface KnownCase {
  readonly code?: string;
  readonly title: string;
  readonly errorMessage?: string;
  readonly resolution?: string;
  readonly automated?: boolean;
}
