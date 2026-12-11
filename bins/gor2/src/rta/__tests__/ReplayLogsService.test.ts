import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { QueryRecorder } from '../QueryRecorder.js';
import { OCCURRENCE_SCOPE } from '../queryIdentity.js';
import { RecordingLogsService } from '../RecordingLogsService.js';
import { ReplayBook } from '../ReplayBook.js';
import { ReplayLogsService } from '../ReplayLogsService.js';
import { fakeLogs, WINDOW } from './fakeLogs.js';

async function record(): Promise<QueryRecorder> {
  const recorder = new QueryRecorder();
  recorder.startOccurrence('ev-1');
  const logs = new RecordingLogsService(fakeLogs(['fallback']).service, OCCURRENCE_SCOPE, recorder);
  await logs.queryWithStatistics(['g'], 'fields saturated', WINDOW);
  await logs.queryWithStatistics(['g'], 'fields saturated', { ...WINDOW, start: new Date('2026-01-01T10:15:00Z') });
  await logs.queryWithStatistics(['g'], 'fail', WINDOW).catch(() => undefined);
  logs.getConfiguredSources();
  return recorder;
}

describe('ReplayLogsService', () => {
  it('answers each read with the recording of the same identity, saturated answers and errors included', async () => {
    const recorder = await record();
    const book = new ReplayBook(recorder.queries, recorder.sources);
    const replay = new ReplayLogsService(book, OCCURRENCE_SCOPE);
    const saturated = await replay.queryWithStatistics(['g'], 'fields saturated', WINDOW);
    assert.equal(saturated.queryExecutions[0]?.unreadPages, 'budget');
    const narrowed = await replay.queryWithStatistics(['g'], 'fields saturated', {
      ...WINDOW,
      start: new Date('2026-01-01T10:15:00Z'),
    });
    assert.equal(narrowed.rows.length, 1);
    await assert.rejects(replay.queryWithStatistics(['g'], 'fail', WINDOW), /AccessDenied/);
    assert.deepEqual(
      replay.getConfiguredSources().map((source) => source.key),
      ['fallback'],
    );
    assert.deepEqual(book.missing, []);
  });

  it('finds no recording for a changed query, window or scope, and notes it as missing', async () => {
    const recorder = await record();
    const book = new ReplayBook(recorder.queries, recorder.sources);
    const replay = new ReplayLogsService(book, OCCURRENCE_SCOPE);
    await assert.rejects(replay.queryWithStatistics(['g'], 'fields changed', WINDOW), /No recorded answer/);
    await assert.rejects(
      replay.queryWithStatistics(['g'], 'fields saturated', { ...WINDOW, end: new Date('2026-01-01T11:00:00Z') }),
      /No recorded answer/,
    );
    await assert.rejects(
      replay.forTarget({ region: 'eu-south-1' }).queryWithStatistics(['g'], 'fields saturated', WINDOW),
      /No recorded answer/,
    );
    assert.equal(book.missing.length, 3);
  });
});
