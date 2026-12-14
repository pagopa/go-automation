import type { QuerySink } from '../types/QuerySink.js';
import type { RecordedQuery } from '../types/RecordedQuery.js';
import type { RecordedSources } from '../types/RecordedSources.js';

/**
 * The recording of one `rta` run. Occurrences run one at a time, so every read belongs to the occurrence started last.
 */
export class QueryRecorder implements QuerySink {
  private occurrenceId = '';
  private readonly recordedQueries: RecordedQuery[] = [];
  private readonly recordedSources: RecordedSources[] = [];

  /**
   * Attributes the following reads to an occurrence.
   *
   * @param occurrenceId - The Watchtower event id
   */
  startOccurrence(occurrenceId: string): void {
    this.occurrenceId = occurrenceId;
  }

  record(entry: Omit<RecordedQuery, 'occurrenceId'>): void {
    this.recordedQueries.push({ occurrenceId: this.occurrenceId, ...entry });
  }

  recordSources(scope: string, keys: ReadonlyArray<string>): void {
    this.recordedSources.push({ occurrenceId: this.occurrenceId, scope, keys: [...keys] });
  }

  /** @returns The reads recorded so far */
  get queries(): ReadonlyArray<RecordedQuery> {
    return this.recordedQueries;
  }

  /** @returns The source listings recorded so far */
  get sources(): ReadonlyArray<RecordedSources> {
    return this.recordedSources;
  }
}
