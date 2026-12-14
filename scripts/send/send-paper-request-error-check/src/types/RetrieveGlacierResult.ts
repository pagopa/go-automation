import type { GlacierItem } from './GlacierItem.js';

/**
 * Risultati dell'elaborazione per il ripristino da S3 Glacier
 */
export interface RetrieveGlacierResult {
  readonly totalItems: number;
  readonly skippedByUser: boolean;
  readonly restoredCount: number;
  readonly alreadyInProgressCount: number;
  readonly alreadyAvailableCount: number;
  readonly errorsCount: number;
  readonly failedItems?: ReadonlyArray<GlacierItem>;
}
