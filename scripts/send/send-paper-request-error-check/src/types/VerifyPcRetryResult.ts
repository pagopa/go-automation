import type { PcRetryDiscardedItem } from './PcRetryDiscardedItem.js';

/**
 * Risultati dell'elaborazione per la verifica PCRETRY su pn-EcRichiesteMetadati
 */
export interface VerifyPcRetryResult {
  readonly totalChecked: number;
  readonly toResubmitCount: number;
  readonly discardedCount: number;
  readonly errorsCount: number;
  readonly toResubmitRequestIds: ReadonlyArray<string>;
  readonly discardedItems: ReadonlyArray<PcRetryDiscardedItem>;
  readonly statusCounters: Readonly<Record<string, number>>;
}
