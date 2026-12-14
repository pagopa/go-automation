import type { RecordedQuery } from './RecordedQuery.js';

/** Where the recording readers write. */
export interface QuerySink {
  record(entry: Omit<RecordedQuery, 'occurrenceId'>): void;
  recordSources(scope: string, keys: ReadonlyArray<string>): void;
}
