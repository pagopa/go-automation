import type { GlacierItem } from './GlacierItem.js';

/**
 * Elementi Glacier idonei al ripristino e quelli la cui verifica è fallita
 */
export interface FilterGlacierResult {
  readonly eligibleItems: ReadonlyArray<GlacierItem>;
  readonly failedItems: ReadonlyArray<GlacierItem>;
  readonly errorCount: number;
}
