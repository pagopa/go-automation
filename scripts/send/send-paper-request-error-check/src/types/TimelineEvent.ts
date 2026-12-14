/**
 * Evento di timeline usato dai criteri di esclusione delle notifiche
 */
export interface TimelineEvent {
  readonly category?: string;
  readonly timestamp?: string;
  readonly timelineElementId?: string;
}
