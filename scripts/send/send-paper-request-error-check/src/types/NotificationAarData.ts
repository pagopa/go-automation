import type { TimelineEvent } from './TimelineEvent.js';

/**
 * Chiavi degli AAR ed eventi di timeline di una notifica letti da pn-Timelines
 */
export interface NotificationAarData {
  readonly aarKeys: ReadonlyArray<string>;
  readonly timelineEvents: ReadonlyArray<TimelineEvent>;
  readonly notificationSentAt?: string;
}
