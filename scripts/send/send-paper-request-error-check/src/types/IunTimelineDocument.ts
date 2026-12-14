import type { TimelineElement } from './TimelineElement.js';

/**
 * Struttura del documento timeline per una notifica IUN.
 */
export interface IunTimelineDocument {
  readonly iun: string;
  readonly paId?: string;
  readonly notificationSentAt?: string;
  readonly timeline: ReadonlyArray<TimelineElement>;
}
