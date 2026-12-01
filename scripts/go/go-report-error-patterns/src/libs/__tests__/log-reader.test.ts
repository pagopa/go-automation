import assert from 'node:assert/strict';
import test, { mock } from 'node:test';
import { readLogsForOccurrence } from '../log-reader.js';
import { composeLogReadQuery } from '../query-templates.js';
import { alarmOccurrence, logsResult } from './logFixtures.js';

const fields = [
  { field: 'goPatternText', value: 'server error' },
  { field: '@timestamp', value: '2026-11-25 13:14:15.123' },
  { field: '@ptr', value: 'event-a' },
];
const query = composeLogReadQuery({ lines: [], patternField: '@message' });
const occurrence = alarmOccurrence();

test('reads text, UTC timestamp, record pointer and statistics in one query', async () => {
  const queryWithStatistics = mock.fn(async () => Promise.resolve(logsResult([fields])));
  const warning = mock.fn<(message: string) => void>();
  const result = await readLogsForOccurrence({ queryWithStatistics }, '/logs', query, occurrence, { warning });
  assert.equal(queryWithStatistics.mock.callCount(), 1);
  assert.deepEqual(queryWithStatistics.mock.calls[0]?.arguments, [
    ['/logs'],
    query,
    { start: occurrence.queryStartTime, end: occurrence.queryEndTime },
    { paginateResults: false },
  ]);
  assert.deepEqual(result.rows, [
    { text: 'server error', timestamp: Date.parse('2026-11-25T13:14:15.123Z'), pointer: 'event-a' },
  ]);
  assert.equal(result.statistics.bytesScanned, 1024);
  assert.equal(warning.mock.callCount(), 0);
});

test('warns only above the cap and includes the actual number of rows downloaded', async () => {
  const response = Array.from({ length: 10_000 }, () => fields);
  const queryWithStatistics = mock.fn(async () => Promise.resolve(logsResult(response)));
  const warning = mock.fn<(message: string) => void>();
  const reader = { queryWithStatistics };
  assert.equal((await readLogsForOccurrence(reader, '/logs', query, occurrence, { warning })).rows.length, 10_000);
  assert.equal(warning.mock.callCount(), 0);

  queryWithStatistics.mock.mockImplementation(async () =>
    Promise.resolve(logsResult(response.slice(0, 9_999), 10_001)),
  );
  const truncated = await readLogsForOccurrence(reader, '/logs', query, occurrence, { warning });
  assert.equal(truncated.rows.length, 9_999);
  assert.equal(warning.mock.callCount(), 1);
  assert.match(warning.mock.calls[0]?.arguments[0] ?? '', /2026-11-25T13:14:15\.000Z.*10001.*9999/);
  assert.equal(queryWithStatistics.mock.callCount(), 2);
});

test('warns when the query left pages unread even below the cap', async () => {
  const result = logsResult([fields], 5);
  const unread = {
    ...result,
    queryExecutions: result.queryExecutions.map((execution) => ({ ...execution, unreadPages: 'budget' as const })),
  };
  const warning = mock.fn<(message: string) => void>();
  const read = await readLogsForOccurrence(
    { queryWithStatistics: async () => Promise.resolve(unread) },
    '/logs',
    query,
    occurrence,
    { warning },
  );
  assert.equal(read.truncated, true);
  assert.equal(warning.mock.callCount(), 1);
  assert.match(warning.mock.calls[0]?.arguments[0] ?? '', /5 righe corrispondenti, 1 scaricate\.$/);
});
