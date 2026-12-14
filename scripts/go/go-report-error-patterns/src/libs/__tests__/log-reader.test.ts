import type { GOLogsInsightsResultField } from '@pagopa/go-aws/cloudwatch-logs/insights';
import assert from 'node:assert/strict';
import test, { mock } from 'node:test';
import { readLogsForWindow } from '../log-reader.js';
import { composeLogReadQuery } from '../query-templates.js';
import { alarmOccurrence, logsResult } from './logFixtures.js';

const fields = [
  { field: 'goPatternText', value: 'server error' },
  { field: '@timestamp', value: '2026-11-25 13:14:15.123' },
  { field: '@ptr', value: 'event-a' },
];
const query = composeLogReadQuery({ lines: [], patternField: '@message' });
const occurrence = alarmOccurrence();
const window = { start: new Date('2026-11-25T13:13:15.000Z'), end: new Date('2026-11-25T13:15:15.000Z') };

test('reads text, UTC timestamp, record pointer and statistics in one query', async () => {
  const queryWithStatistics = mock.fn(async () => Promise.resolve(logsResult([fields])));
  const warning = mock.fn<(message: string) => void>();
  const result = await readLogsForWindow({ queryWithStatistics }, '/logs', query, occurrence, window, { warning });
  assert.equal(queryWithStatistics.mock.callCount(), 1);
  assert.deepEqual(queryWithStatistics.mock.calls[0]?.arguments, [
    ['/logs'],
    query,
    { start: window.start, end: window.end },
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
  assert.equal((await readLogsForWindow(reader, '/logs', query, occurrence, window, { warning })).rows.length, 10_000);
  assert.equal(warning.mock.callCount(), 0);

  queryWithStatistics.mock.mockImplementation(async () =>
    Promise.resolve(logsResult(response.slice(0, 9_999), 10_001)),
  );
  const truncated = await readLogsForWindow(reader, '/logs', query, occurrence, window, { warning });
  assert.equal(truncated.rows.length, 9_999);
  assert.equal(warning.mock.callCount(), 1);
  assert.match(
    warning.mock.calls[0]?.arguments[0] ?? '',
    /2026-11-25T13:14:15\.000Z \(finestra 2026-11-25T13:13:15\.000Z -> 2026-11-25T13:15:15\.000Z\).*10001.*9999/,
  );
  assert.equal(queryWithStatistics.mock.callCount(), 2);
});

test('warns when the query left pages unread even below the cap', async () => {
  const result = logsResult([fields], 5);
  const unread = {
    ...result,
    queryExecutions: result.queryExecutions.map((execution) => ({ ...execution, unreadPages: 'budget' as const })),
  };
  const warning = mock.fn<(message: string) => void>();
  const read = await readLogsForWindow(
    { queryWithStatistics: async () => Promise.resolve(unread) },
    '/logs',
    query,
    occurrence,
    window,
    { warning },
  );
  assert.equal(read.truncated, true);
  assert.equal(warning.mock.callCount(), 1);
  assert.match(warning.mock.calls[0]?.arguments[0] ?? '', /5 righe corrispondenti, 1 scaricate\.$/);
});

test('keeps only the rows of the half-open window and dates rows without a valid time at its start', async () => {
  const fractional = { start: new Date('2026-11-25T13:13:15.250Z'), end: new Date('2026-11-25T13:15:15.500Z') };
  const row = (timestamp: string | undefined, pointer: string): GOLogsInsightsResultField[] => [
    { field: 'goPatternText', value: 'server error' },
    ...(timestamp === undefined ? [] : [{ field: '@timestamp', value: timestamp }]),
    { field: '@ptr', value: pointer },
  ];
  const queryWithStatistics = mock.fn(async () =>
    Promise.resolve(
      logsResult([
        row('2026-11-25 13:13:15.249', 'before'),
        row('2026-11-25 13:13:15.250', 'start'),
        row('2026-11-25 13:15:15.499', 'last'),
        row('2026-11-25 13:15:15.500', 'end'),
        row(undefined, 'untimed'),
        row('not a date', 'malformed'),
      ]),
    ),
  );
  const read = await readLogsForWindow({ queryWithStatistics }, '/logs', query, occurrence, fractional, {
    warning: () => undefined,
  });
  // Logs Insights receives the window rounded outwards to whole seconds.
  assert.deepEqual(queryWithStatistics.mock.calls[0]?.arguments.slice(2, 3), [
    { start: new Date('2026-11-25T13:13:15.000Z'), end: new Date('2026-11-25T13:15:16.000Z') },
  ]);
  const start = fractional.start.getTime();
  assert.deepEqual(
    read.rows.map(({ pointer, timestamp }) => [pointer, timestamp - start]),
    [
      ['malformed', 0],
      ['start', 0],
      ['untimed', 0],
      ['last', 120_249],
    ],
  );
  assert.equal(read.rowsReceived, 6);
});
