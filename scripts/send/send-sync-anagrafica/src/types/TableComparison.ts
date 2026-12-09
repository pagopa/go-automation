import type { ItemDifference } from './ItemDifference.js';

/** What the comparison of one table found. */
export interface TableComparison {
  /** Items on both sides that are not equal. */
  readonly different: ReadonlyArray<ItemDifference>;

  /** Items only the table holds, which no protected key explains. */
  readonly onlyLive: ReadonlyArray<ItemDifference>;

  /** Items only the repository declares. */
  readonly onlyRepository: ReadonlyArray<ItemDifference>;

  /** Live-only items a protected key accounts for. */
  readonly protectedItems: ReadonlyArray<ItemDifference>;

  /** Items the file declares that the protected key forbids it to. */
  readonly protectedInFile: ReadonlyArray<ItemDifference>;
}
