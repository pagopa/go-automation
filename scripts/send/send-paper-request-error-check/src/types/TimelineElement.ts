/**
 * Struttura di un elemento di timeline estratto.
 */
export interface TimelineElement {
  readonly timelineElementId: string;
  readonly category: string;
  readonly timestamp: string;
  readonly details?: Record<string, unknown>;
}
