import type { AlarmLogRow } from './AlarmLogRow.js';
import type { AlarmOccurrence } from './AlarmOccurrence.js';

/** Rows of one occurrence, read again from the start at every call of `rows`. */
export interface OccurrenceRowSource {
  readonly occurrence: AlarmOccurrence;
  rows(): AsyncIterable<AlarmLogRow>;
}
