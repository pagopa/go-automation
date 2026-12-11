import type { RecordedOccurrence } from './RecordedOccurrence.js';
import type { RecordedQuery } from './RecordedQuery.js';
import type { RecordedSources } from './RecordedSources.js';

/** What `rta` saved for `replay`: the occurrences, their checks and analyses, and every read with its answer. */
export interface RtaRecording {
  readonly region: string;
  readonly profiles: ReadonlyArray<string>;
  readonly directory: ReadonlyArray<string>;
  readonly occurrences: ReadonlyArray<RecordedOccurrence>;
  readonly queries: ReadonlyArray<RecordedQuery>;
  readonly sources: ReadonlyArray<RecordedSources>;
}
