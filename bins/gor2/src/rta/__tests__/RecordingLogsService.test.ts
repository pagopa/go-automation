import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { QueryRecorder } from '../QueryRecorder.js';
import { OCCURRENCE_SCOPE } from '../queryIdentity.js';
import { RecordingLogsService } from '../RecordingLogsService.js';
import { fakeLogs, WINDOW } from './fakeLogs.js';

describe('RecordingLogsService', () => {
  it('answers as the reader it wraps and records answers and errors with their scope', async () => {
    const recorder = new QueryRecorder();
    recorder.startOccurrence('ev-1');
    const logs = new RecordingLogsService(fakeLogs(['fallback']).service, OCCURRENCE_SCOPE, recorder);
    const result = await logs.queryWithStatistics(['g'], 'fields @message', WINDOW, {
      partialResults: true,
      maxPollAttempts: 3,
    });
    assert.equal(result.rows.length, 1);
    await assert.rejects(
      logs.forTarget({ accountId: '000000000000', region: 'eu-south-1' }).queryWithStatistics(['g'], 'fail', WINDOW),
      /AccessDenied/,
    );
    const [source] = logs.getConfiguredSources();
    await source?.service.query(['g'], 'fields 1', WINDOW);

    assert.deepEqual(
      recorder.queries.map((query) => [query.occurrenceId, query.method, query.scope, query.error !== undefined]),
      [
        ['ev-1', 'queryWithStatistics', 'occurrence', false],
        ['ev-1', 'queryWithStatistics', 'occurrence>target:000000000000@eu-south-1', true],
        ['ev-1', 'query', 'occurrence>source:fallback', false],
      ],
    );
    assert.deepEqual(recorder.queries[0]?.options, { partialResults: true });
    assert.deepEqual(recorder.sources, [{ occurrenceId: 'ev-1', scope: 'occurrence', keys: ['fallback'] }]);
  });
});
