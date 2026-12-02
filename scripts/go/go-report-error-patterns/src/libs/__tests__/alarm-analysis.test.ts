import type { AWSCloudWatchLogsTimeRange } from '@pagopa/go-aws/cloudwatch-logs/insights';
import { formatBytes } from '@pagopa/go-common/utils';
import assert from 'node:assert/strict';
import test, { mock, type Mock } from 'node:test';
import type { AlarmOccurrence } from '../../types/AlarmOccurrence.js';
import { analyzeLogOccurrences, readComparisonOperator } from '../alarm-analysis.js';
import { prepareAlarmConfigs } from '../alarm-config.js';
import { buildAllReports } from '../report.js';
import { renderHtmlReport } from '../reports/htmlReport.js';
import { alarmOccurrence, logsResult, withTemporaryCache, cacheIn } from './logFixtures.js';

const config = {
  alarmName: 'interop-selfcare-1.0-prod-apigw-5xx',
  alarmHistoryStartDate: '2026-11-25T10:00:00Z',
  alarmHistoryEndDate: '2026-11-25T15:00:00Z',
  profile: 'test-profile',
  queryVariables: { apigwId: 'test-api' },
};
const occurrences = [alarmOccurrence(), alarmOccurrence('2026-11-25T13:15:15Z')];

type LogMessageHandler = (message: string) => void;

function testLogger(): Record<'info' | 'text' | 'warning', Mock<LogMessageHandler>> {
  return {
    info: mock.fn<(message: string) => void>(),
    text: mock.fn<(message: string) => void>(),
    warning: mock.fn<(message: string) => void>(),
  };
}

test('default Drain path reads one query per occurrence, restores stable masks and reuses the cache', async () => {
  const [settings] = prepareAlarmConfigs(config, ['test-profile']);
  assert.ok(settings);
  const uuid = '550e8400-e29b-41d4-a716-446655440000';
  const queryWithStatistics = mock.fn(
    async (_groups: ReadonlyArray<string>, _query: string, { start }: AWSCloudWatchLogsTimeRange) => {
      const event = start.getTime() === occurrences[0]?.queryWindows[0]?.start.getTime() ? '1' : '2';
      return Promise.resolve(
        logsResult([
          [
            { field: 'goPatternText', value: `10.0.0.${event} - 504 - /tenants/${uuid}/agreements` },
            { field: '@timestamp', value: start.toISOString() },
            { field: '@ptr', value: event },
          ],
        ]),
      );
    },
  );
  await withTemporaryCache(async (directory) => {
    const logger = testLogger();
    const results = await analyzeLogOccurrences(
      logger,
      { queryWithStatistics },
      settings,
      occurrences,
      cacheIn(directory),
    );
    assert.equal(queryWithStatistics.mock.callCount(), 2);
    assert.equal(results.length, 2);
    for (const result of results) {
      assert.deepEqual(result.patterns, [
        { pattern: `<*> - 504 - /tenants/${uuid}/agreements`, ratio: 1, sampleCount: 1 },
      ]);
    }
    for (const call of queryWithStatistics.mock.calls) {
      assert.match(call.arguments[1], /filter apigwId = "test-api"[\s\S]*limit 10000$/);
      assert.doesNotMatch(call.arguments[1], /^\| pattern/m);
    }
    assert.ok(
      logger.info.mock.calls.some(
        (call) => call.arguments[0] === `Query eseguite: 2 · byte analizzati: ${formatBytes(2048)}`,
      ),
    );
    assert.equal(logger.warning.mock.callCount(), 0);

    const cachedLogger = testLogger();
    const cached = await analyzeLogOccurrences(
      cachedLogger,
      { queryWithStatistics },
      settings,
      occurrences,
      cacheIn(directory),
    );
    assert.equal(queryWithStatistics.mock.callCount(), 2);
    assert.deepEqual(cached, results);
    assert.ok(
      cachedLogger.info.mock.calls.some((call) => call.arguments[0] === 'Query eseguite: 0 · byte analizzati: 0 B'),
    );
    assert.ok(cachedLogger.text.mock.calls.some((call) => call.arguments[0].endsWith('righe dalla cache.')));

    await analyzeLogOccurrences(testLogger(), { queryWithStatistics }, settings, occurrences, cacheIn(directory, true));
    assert.equal(queryWithStatistics.mock.callCount(), 4);
  });
});

test('a truncated read repeats its warning when it comes from the cache', async () => {
  const [settings] = prepareAlarmConfigs(config, ['test-profile']);
  assert.ok(settings);
  const service = {
    queryWithStatistics: async () =>
      Promise.resolve(logsResult([[{ field: 'goPatternText', value: 'server error' }]], 20_000)),
  };
  await withTemporaryCache(async (directory) => {
    for (const source of ['scaricate.', 'scaricate (dalla cache).']) {
      const logger = testLogger();
      await analyzeLogOccurrences(logger, service, settings, occurrences.slice(0, 1), cacheIn(directory));
      assert.match(logger.warning.mock.calls[0]?.arguments[0] ?? '', /20000 righe corrispondenti, 1 /);
      assert.ok(logger.warning.mock.calls[0]?.arguments[0].endsWith(source));
    }
  });
});

test('CloudWatch has one native query and one token resolution query per applicable occurrence', async () => {
  const [settings] = prepareAlarmConfigs({ ...config, patternEngine: 'cloudwatch', resolveStaticTokens: true }, [
    'test-profile',
  ]);
  assert.ok(settings);
  const queryWithStatistics = mock.fn(async (_groups: ReadonlyArray<string>, query: string) => {
    if (query.endsWith('| pattern msg')) {
      assert.match(
        query,
        /\| filter \(toMillis\(@timestamp\) >= \d+ and toMillis\(@timestamp\) < \d+\)\n\| pattern msg$/,
      );
      return Promise.resolve(
        logsResult([
          [
            { field: '@pattern', value: '<*> - <*> - <*>' },
            { field: '@ratio', value: '1' },
          ],
        ]),
      );
    }
    assert.match(query, /filter status >= 500[\s\S]*parse msg /);
    return Promise.resolve(
      logsResult([
        [
          { field: 'cd1', value: '1' },
          { field: 'v1', value: '504' },
        ],
      ]),
    );
  });
  const logger = testLogger();
  const results = await withTemporaryCache(async (directory) =>
    analyzeLogOccurrences(logger, { queryWithStatistics }, settings, occurrences, cacheIn(directory)),
  );
  assert.equal(queryWithStatistics.mock.callCount(), 4);
  assert.deepEqual(
    results.map(({ patterns }) => patterns[0]?.pattern),
    ['<*> - 504 - <*>', '<*> - 504 - <*>'],
  );
  assert.ok(
    logger.info.mock.calls.some(
      (call) => call.arguments[0] === `Query eseguite: 4 · byte analizzati: ${formatBytes(4096)}`,
    ),
  );
});

test('warns about an empty query result for either engine', async () => {
  for (const patternEngine of ['drain', 'cloudwatch'] as const) {
    const [settings] = prepareAlarmConfigs({ ...config, patternEngine }, ['test-profile']);
    assert.ok(settings);
    const logger = testLogger();
    const service = { queryWithStatistics: async () => Promise.resolve(logsResult([])) };
    const results = await withTemporaryCache(async (directory) =>
      analyzeLogOccurrences(logger, service, settings, occurrences, cacheIn(directory)),
    );
    assert.ok(results.every(({ patterns }) => patterns.length === 0));
    assert.equal(logger.warning.mock.callCount(), 1);
    assert.match(logger.warning.mock.calls[0]?.arguments[0] ?? '', /Nessuna riga.*queryVariables/);
  }
});

test('a failed occurrence query stops the analysis instead of returning partial results', async () => {
  for (const patternEngine of ['drain', 'cloudwatch']) {
    const [settings] = prepareAlarmConfigs({ ...config, patternEngine, resolveStaticTokens: false }, ['test-profile']);
    assert.ok(settings);
    let calls = 0;
    const service = {
      queryWithStatistics: async () => {
        calls++;
        if (calls === 2) throw new Error('ThrottlingException');
        return Promise.resolve(logsResult([[{ field: 'goPatternText', value: 'server error' }]]));
      },
    };
    await withTemporaryCache(async (directory) => {
      await assert.rejects(
        analyzeLogOccurrences(testLogger(), service, settings, occurrences, cacheIn(directory)),
        /allarme delle 2026-11-25T13:15:15\.000Z: ThrottlingException/,
      );
    });
  }
});

/** Occurrence with two disjoint windows of two minutes, five minutes apart. */
function twoWindowOccurrence(): AlarmOccurrence {
  return {
    timestamp: new Date('2026-11-25T12:10:00Z'),
    queryWindows: [
      { start: new Date('2026-11-25T12:00:00Z'), end: new Date('2026-11-25T12:02:00Z') },
      { start: new Date('2026-11-25T12:07:00Z'), end: new Date('2026-11-25T12:09:00Z') },
    ],
    evaluatingDatapointTimestamps: [],
  };
}

test('Drain reads each window once, caches it and chains the rows of an occurrence', async () => {
  const [settings] = prepareAlarmConfigs({ ...config, resolveStaticTokens: false }, ['test-profile']);
  assert.ok(settings);
  const multi = twoWindowOccurrence();
  // The second occurrence shares the second window of the first.
  const shared: AlarmOccurrence = {
    ...multi,
    timestamp: new Date('2026-11-25T12:11:00Z'),
    queryWindows: multi.queryWindows.slice(1),
  };
  const queryWithStatistics = mock.fn(
    async (_groups: ReadonlyArray<string>, _query: string, { start }: AWSCloudWatchLogsTimeRange) =>
      Promise.resolve(
        logsResult([
          [
            { field: 'goPatternText', value: `server error at ${start.toISOString()}` },
            { field: '@timestamp', value: start.toISOString() },
          ],
        ]),
      ),
  );
  await withTemporaryCache(async (directory) => {
    for (const refresh of [false, true]) {
      const before = queryWithStatistics.mock.callCount();
      const logger = testLogger();
      const results = await analyzeLogOccurrences(
        logger,
        { queryWithStatistics },
        settings,
        [multi, shared],
        cacheIn(directory, refresh),
      );
      // First run: two windows, the shared one read once. Refresh: the same two reads, not three.
      assert.equal(queryWithStatistics.mock.callCount() - before, 2);
      assert.deepEqual(
        results.map(({ patterns }) => patterns.map(({ sampleCount }) => sampleCount)),
        [[2], [1]],
      );
      assert.ok(logger.info.mock.calls.some((call) => call.arguments[0].includes('2 finestre, 4 min: ')));
    }
    const cachedLogger = testLogger();
    await analyzeLogOccurrences(cachedLogger, { queryWithStatistics }, settings, [multi, shared], cacheIn(directory));
    assert.equal(queryWithStatistics.mock.callCount(), 4);
    assert.equal(
      cachedLogger.text.mock.calls.filter((call) => call.arguments[0].includes('righe dalla cache.')).length,
      3,
    );
  });
});

test('reports count occurrences, not windows, and list the windows with their duration', async () => {
  const [settings] = prepareAlarmConfigs({ ...config, resolveStaticTokens: false }, ['test-profile']);
  assert.ok(settings);
  const multi = twoWindowOccurrence();
  const quietStart = new Date('2026-11-25T13:55:00Z');
  const quiet: AlarmOccurrence = {
    timestamp: new Date('2026-11-25T14:00:00Z'),
    queryWindows: [{ start: quietStart, end: new Date('2026-11-25T14:00:00Z') }],
    evaluatingDatapointTimestamps: [],
  };
  const queryWithStatistics = async (
    _groups: ReadonlyArray<string>,
    _query: string,
    { start }: AWSCloudWatchLogsTimeRange,
  ): Promise<ReturnType<typeof logsResult>> =>
    Promise.resolve(
      start.getTime() >= quietStart.getTime()
        ? logsResult([])
        : logsResult([
            [
              { field: 'goPatternText', value: 'upstream timeout' },
              { field: '@timestamp', value: start.toISOString() },
            ],
          ]),
    );
  const results = await withTemporaryCache(async (directory) =>
    analyzeLogOccurrences(testLogger(), { queryWithStatistics }, settings, [multi, quiet], cacheIn(directory)),
  );
  const reports = buildAllReports('test-profile', config.alarmName, results, {
    alarmQuery: settings.alarmQuery,
    patternEngine: settings.patternEngine,
    timeRange: settings.timeRange,
  });

  const { dominantReport, patternCoverageReport, tiedCombinationsReport } = reports;
  assert.equal(dominantReport.totalOccurrences, 2);
  assert.equal(dominantReport.occurrencesWithPatterns, 1);
  assert.deepEqual(dominantReport.dominantPatterns, [
    { pattern: 'upstream timeout', count: 1, percentage: 50, hasTies: false },
  ]);
  assert.deepEqual(patternCoverageReport.patternCoverage, [{ pattern: 'upstream timeout', count: 1, percentage: 50 }]);
  assert.equal(tiedCombinationsReport.totalOccurrences, 2);
  assert.deepEqual(results[0]?.patterns, [{ pattern: 'upstream timeout', sampleCount: 2, ratio: 1 }]);

  const expected = [
    {
      timestamp: '2026-11-25T12:10:00.000Z',
      windows: [
        { start: '2026-11-25T12:00:00.000Z', end: '2026-11-25T12:02:00.000Z' },
        { start: '2026-11-25T12:07:00.000Z', end: '2026-11-25T12:09:00.000Z' },
      ],
      durationSeconds: 240,
    },
    {
      timestamp: '2026-11-25T14:00:00.000Z',
      windows: [{ start: '2026-11-25T13:55:00.000Z', end: '2026-11-25T14:00:00.000Z' }],
      durationSeconds: 300,
    },
  ];
  assert.deepEqual(dominantReport.occurrences, expected);
  assert.deepEqual(patternCoverageReport.occurrences, expected);
  assert.deepEqual(tiedCombinationsReport.occurrences, expected);

  const page = renderHtmlReport([reports], { generatedAt: new Date(), scriptName: 'test', scriptVersion: '1.0.0' });
  assert.equal(page.match(/<tr data-duration=/g)?.length, 2);
  assert.match(page, /2026-11-25 12:07:00 UTC → 2026-11-25 12:09:00 UTC/);
  assert.match(page, /data-value="540"[\s\S]*9 min[\s\S]*Durata analizzata/);
});

test('the comparison operator lookup warns on a fallback and lets AWS errors stop the analysis', async () => {
  for (const [operator, warnings] of [
    ['GreaterThanThreshold', 0],
    ['LessThanLowerOrGreaterThanUpperThreshold', 1],
    [undefined, 1],
  ] as const) {
    const logger = { warning: mock.fn<(message: string) => void>() };
    const service = { describeAlarmComparisonOperator: async () => Promise.resolve(operator) };
    assert.equal(await readComparisonOperator(service, 'test-alarm', logger), operator);
    assert.equal(logger.warning.mock.callCount(), warnings, String(operator));
  }
  const failing = { describeAlarmComparisonOperator: async () => Promise.reject(new Error('AccessDenied')) };
  await assert.rejects(readComparisonOperator(failing, 'test-alarm', { warning: () => undefined }), /AccessDenied/);
});
