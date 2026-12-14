import type { RecordedQuery } from '../types/RecordedQuery.js';
import type { RecordedSources } from '../types/RecordedSources.js';

/**
 * The recorded reads of one occurrence, served back by exact identity in the order they were made. A read with no
 * recording is noted as missing: whether that leaves the occurrence without evidence is decided at the end.
 */
export class ReplayBook {
  private readonly byIdentity = new Map<string, RecordedQuery[]>();
  private readonly sourcesByScope = new Map<string, ReadonlyArray<string>>();
  private readonly missingReads: string[] = [];

  constructor(queries: ReadonlyArray<RecordedQuery>, sources: ReadonlyArray<RecordedSources>) {
    for (const query of queries) {
      const queue = this.byIdentity.get(query.identity) ?? [];
      queue.push(query);
      this.byIdentity.set(query.identity, queue);
    }
    for (const entry of sources) this.sourcesByScope.set(entry.scope, entry.keys);
  }

  /**
   * Takes the next recording of a read.
   *
   * @param identity - Identity of the read
   * @param label - How to name the read if it is missing
   * @returns The recording, or `undefined` when there is none left
   */
  take(identity: string, label: string): RecordedQuery | undefined {
    const queue = this.byIdentity.get(identity);
    const next = queue?.shift();
    if (next === undefined) this.missingReads.push(label);
    return next;
  }

  /**
   * The source keys recorded for a reader.
   *
   * @param scope - The reader scope
   * @returns The keys, empty when none were recorded
   */
  sourcesOf(scope: string): ReadonlyArray<string> {
    return this.sourcesByScope.get(scope) ?? [];
  }

  /** @returns The reads that found no recording */
  get missing(): ReadonlyArray<string> {
    return this.missingReads;
  }
}
