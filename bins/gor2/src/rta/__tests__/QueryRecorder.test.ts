import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { QueryRecorder } from '../QueryRecorder.js';

describe('QueryRecorder', () => {
  it('attributes each read to the occurrence started last', () => {
    const recorder = new QueryRecorder();
    const entry = {
      method: 'query' as const,
      scope: 'occurrence',
      identity: 'i',
      logGroups: [],
      query: 'q',
      start: 's',
      end: 'e',
      options: {},
    };
    recorder.startOccurrence('ev-1');
    recorder.record(entry);
    recorder.startOccurrence('ev-2');
    recorder.record(entry);
    recorder.recordSources('occurrence', ['a']);
    assert.deepEqual(
      recorder.queries.map((query) => query.occurrenceId),
      ['ev-1', 'ev-2'],
    );
    assert.equal(recorder.sources[0]?.occurrenceId, 'ev-2');
  });
});
