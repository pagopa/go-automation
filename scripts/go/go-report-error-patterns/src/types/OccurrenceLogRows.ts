import type { AlarmLogRow } from './AlarmLogRow.js';
import type { AlarmOccurrence } from './AlarmOccurrence.js';

/** Rows downloaded independently for one occurrence of an alarm. */
export interface OccurrenceLogRows {
  readonly occurrence: AlarmOccurrence;
  readonly rows: ReadonlyArray<AlarmLogRow>;
}
