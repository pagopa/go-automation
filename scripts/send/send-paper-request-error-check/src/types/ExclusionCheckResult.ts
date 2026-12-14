import type { ExclusionReason } from './ExclusionReason.js';

/**
 * Esito della verifica di esclusione di una notifica in base alla timeline
 */
export interface ExclusionCheckResult {
  readonly excluded: boolean;
  readonly reason?: ExclusionReason;
  readonly eventTimestamp?: string;
}
