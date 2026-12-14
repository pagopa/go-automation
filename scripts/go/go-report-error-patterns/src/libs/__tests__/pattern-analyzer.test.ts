import type { AWSCloudWatchLogsTimeRange } from '@pagopa/go-aws/cloudwatch-logs/insights';
import assert from 'node:assert/strict';
import test, { mock } from 'node:test';
import type { PatternQuery } from '../../types/PatternQuery.js';
import { composeWindowFilter } from '../occurrence-windows.js';
import { composePatternQuery } from '../query-templates.js';
import { logsResult } from './logFixtures.js';
import {
  extractPatternFromRow,
  toComparableRatio,
  roundToDecimals,
  extractDominantPattern,
  isTiedOccurrence,
  extractTiedPatterns,
  aggregateDominantPatterns,
  aggregatePatternCoverage,
  aggregateTiedCombinations,
  buildPatternResolutionQuery,
  resolvePatternTokens,
  applyPatternResolutions,
  queryPatternsForOccurrence,
  type OccurrenceQueryResult,
} from '../pattern-analyzer.js';

const mockOccurrence = {
  timestamp: new Date('2026-11-01T12:00:00Z'),
  queryWindows: [{ start: new Date('2026-11-01T11:58:00Z'), end: new Date('2026-11-01T12:01:00Z') }],
  evaluatingDatapointTimestamps: [],
};

test('extractPatternFromRow extracts ratio, sampleCount and pattern correctly by name and index', () => {
  const rowNamed = [
    { field: '@ratio', value: '0.25' },
    { field: 'other', value: 'xxx' },
    { field: '@sampleCount', value: '10' },
    { field: '@pattern', value: 'Error: Connection reset by peer' },
  ];
  const resultNamed = extractPatternFromRow(rowNamed);
  assert.ok(resultNamed);
  assert.strictEqual(resultNamed.pattern, 'Error: Connection reset by peer');
  assert.strictEqual(resultNamed.ratio, 0.25);
  assert.strictEqual(resultNamed.sampleCount, 10);

  // By column position (1: ratio, 5: sampleCount, 8: pattern in 1-based indexing)
  const rowPositional = [
    { field: 'col1', value: '0.75' },
    { field: 'col2', value: 'foo' },
    { field: 'col3', value: 'bar' },
    { field: 'col4', value: 'baz' },
    { field: 'col5', value: '30' },
    { field: 'col6', value: 'qux' },
    { field: 'col7', value: 'quux' },
    { field: 'col8', value: 'Exception occurred in cluster' },
  ];
  const resultPositional = extractPatternFromRow(rowPositional);
  assert.ok(resultPositional);
  assert.strictEqual(resultPositional.pattern, 'Exception occurred in cluster');
  assert.strictEqual(resultPositional.ratio, 0.75);
  assert.strictEqual(resultPositional.sampleCount, 30);

  // Row with missing pattern
  const rowEmpty = [{ field: 'other', value: 'abc' }];
  assert.strictEqual(extractPatternFromRow(rowEmpty), null);
});

test('toComparableRatio and roundToDecimals handle numbers, strings and edge cases', () => {
  assert.strictEqual(toComparableRatio(0.45), 0.45);
  assert.strictEqual(toComparableRatio('0.45'), 0.45);
  assert.strictEqual(toComparableRatio(undefined), null);
  assert.strictEqual(toComparableRatio('n/a'), null);

  assert.strictEqual(roundToDecimals(0.123456, 4), 0.1235);
  assert.strictEqual(roundToDecimals(0.12344, 4), 0.1234);
});

test('extractDominantPattern selects pattern with highest ratio or fallback to sampleCount', () => {
  const resultRatio: OccurrenceQueryResult = {
    occurrence: mockOccurrence,
    patterns: [
      { pattern: 'Pattern A', ratio: 0.2, sampleCount: 20 },
      { pattern: 'Pattern B', ratio: 0.8, sampleCount: 10 },
    ],
  };
  const dominantRatio = extractDominantPattern(resultRatio);
  assert.ok(dominantRatio);
  assert.strictEqual(dominantRatio.pattern, 'Pattern B');

  // Fallback to sampleCount when ratio is missing / not numeric
  const resultFallback: OccurrenceQueryResult = {
    occurrence: mockOccurrence,
    patterns: [
      { pattern: 'Pattern A', ratio: 'n/a', sampleCount: 15 },
      { pattern: 'Pattern B', ratio: undefined, sampleCount: 50 },
    ],
  };
  const dominantFallback = extractDominantPattern(resultFallback);
  assert.ok(dominantFallback);
  assert.strictEqual(dominantFallback.pattern, 'Pattern B');

  // Empty patterns
  const resultEmpty: OccurrenceQueryResult = {
    occurrence: mockOccurrence,
    patterns: [],
  };
  assert.strictEqual(extractDominantPattern(resultEmpty), null);

  // Tie selects first in array
  const resultTie: OccurrenceQueryResult = {
    occurrence: mockOccurrence,
    patterns: [
      { pattern: 'Pattern First', ratio: 0.5 },
      { pattern: 'Pattern Second', ratio: 0.5 },
    ],
  };
  const dominantTie = extractDominantPattern(resultTie);
  assert.ok(dominantTie);
  assert.strictEqual(dominantTie.pattern, 'Pattern First');
});

test('isTiedOccurrence and extractTiedPatterns detect ties accurately', () => {
  const occurrenceNoTie: OccurrenceQueryResult = {
    occurrence: mockOccurrence,
    patterns: [
      { pattern: 'Pattern A', ratio: 0.6 },
      { pattern: 'Pattern B', ratio: 0.4 },
    ],
  };
  assert.strictEqual(isTiedOccurrence(occurrenceNoTie), false);
  assert.deepStrictEqual(extractTiedPatterns(occurrenceNoTie), []);

  const occurrenceTie: OccurrenceQueryResult = {
    occurrence: mockOccurrence,
    patterns: [
      { pattern: 'Pattern A', ratio: 0.5 },
      { pattern: 'Pattern B', ratio: 0.5 },
      { pattern: 'Pattern C', ratio: 0.1 },
    ],
  };
  assert.strictEqual(isTiedOccurrence(occurrenceTie), true);
  const tied = extractTiedPatterns(occurrenceTie);
  assert.strictEqual(tied.length, 2);
  assert.strictEqual(tied[0]?.pattern, 'Pattern A');
  assert.strictEqual(tied[1]?.pattern, 'Pattern B');

  // Single pattern cannot be tied
  const occurrenceSingle: OccurrenceQueryResult = {
    occurrence: mockOccurrence,
    patterns: [{ pattern: 'Pattern A', ratio: 1.0 }],
  };
  assert.strictEqual(isTiedOccurrence(occurrenceSingle), false);
  assert.deepStrictEqual(extractTiedPatterns(occurrenceSingle), []);
});

test('aggregateDominantPatterns aggregates dominant pattern counts and ties across occurrences', () => {
  const results: OccurrenceQueryResult[] = [
    // Occurrence 1: timeout dominant (70%)
    {
      occurrence: mockOccurrence,
      patterns: [
        { pattern: 'timeout', ratio: 0.7 },
        { pattern: 'connection_reset', ratio: 0.3 },
      ],
    },
    // Occurrence 2: timeout dominant (100%)
    {
      occurrence: mockOccurrence,
      patterns: [{ pattern: 'timeout', ratio: 1.0 }],
    },
    // Occurrence 3: tie between timeout and connection_reset (50% each) -> timeout selected (first), hasTies = true
    {
      occurrence: mockOccurrence,
      patterns: [
        { pattern: 'timeout', ratio: 0.5 },
        { pattern: 'connection_reset', ratio: 0.5 },
      ],
    },
    // Occurrence 4: no patterns
    {
      occurrence: mockOccurrence,
      patterns: [],
    },
  ];

  const agg = aggregateDominantPatterns(results);
  assert.strictEqual(agg.totalOccurrences, 4);
  assert.strictEqual(agg.occurrencesWithPatterns, 3);
  assert.strictEqual(agg.occurrencesWithoutPatterns, 1);
  assert.strictEqual(agg.dominantPatterns.length, 1);

  // timeout was dominant in 3 occurrences out of 4 total occurrences = 75.0%
  assert.strictEqual(agg.dominantPatterns[0]?.pattern, 'timeout');
  assert.strictEqual(agg.dominantPatterns[0]?.count, 3);
  assert.strictEqual(agg.dominantPatterns[0]?.percentage, 75);
  assert.strictEqual(agg.dominantPatterns[0]?.hasTies, true);
});

test('aggregatePatternCoverage counts distinct occurrences per pattern', () => {
  const results: OccurrenceQueryResult[] = [
    {
      occurrence: mockOccurrence,
      patterns: [
        { pattern: 'timeout', ratio: 0.8 },
        { pattern: 'timeout', ratio: 0.1 }, // duplicate in same occurrence counts as 1
        { pattern: 'connection_reset', ratio: 0.1 },
      ],
    },
    {
      occurrence: mockOccurrence,
      patterns: [{ pattern: 'timeout', ratio: 1.0 }],
    },
    {
      occurrence: mockOccurrence,
      patterns: [],
    },
  ];

  const agg = aggregatePatternCoverage(results);
  assert.strictEqual(agg.totalOccurrences, 3);
  assert.strictEqual(agg.occurrencesWithPatterns, 2);
  assert.strictEqual(agg.occurrencesWithoutPatterns, 1);

  // timeout in 2 occurrences out of 3 = 66.666...%
  const timeoutItem = agg.patternCoverage.find((p) => p.pattern === 'timeout');
  assert.ok(timeoutItem);
  assert.strictEqual(timeoutItem.count, 2);
  assert.strictEqual(roundToDecimals(timeoutItem.percentage, 2), 66.67);

  // connection_reset in 1 occurrence out of 3 = 33.333...%
  const connItem = agg.patternCoverage.find((p) => p.pattern === 'connection_reset');
  assert.ok(connItem);
  assert.strictEqual(connItem.count, 1);
  assert.strictEqual(roundToDecimals(connItem.percentage, 2), 33.33);
});

test('aggregateTiedCombinations groups tied combinations and handles no-ties case', () => {
  // Case with ties
  const resultsWithTies: OccurrenceQueryResult[] = [
    {
      occurrence: mockOccurrence,
      patterns: [
        { pattern: 'error_b', ratio: 0.5 },
        { pattern: 'error_a', ratio: 0.5 },
      ],
    },
    {
      occurrence: mockOccurrence,
      patterns: [
        { pattern: 'error_a', ratio: 0.5 },
        { pattern: 'error_b', ratio: 0.5 },
      ],
    },
    {
      occurrence: mockOccurrence,
      patterns: [{ pattern: 'error_c', ratio: 1.0 }],
    },
  ];

  const aggWithTies = aggregateTiedCombinations(resultsWithTies);
  assert.strictEqual(aggWithTies.totalOccurrences, 3);
  assert.strictEqual(aggWithTies.message, null);
  assert.strictEqual(aggWithTies.tiedCombinations.length, 1);
  // Canonical combination sorted alphabetically: ['error_a', 'error_b']
  assert.deepStrictEqual(aggWithTies.tiedCombinations[0]?.patterns, ['error_a', 'error_b']);
  assert.strictEqual(aggWithTies.tiedCombinations[0]?.count, 2);
  assert.strictEqual(roundToDecimals(aggWithTies.tiedCombinations[0]?.percentage ?? 0, 2), 66.67);

  // Case with no ties
  const resultsNoTies: OccurrenceQueryResult[] = [
    {
      occurrence: mockOccurrence,
      patterns: [{ pattern: 'error_a', ratio: 1.0 }],
    },
  ];

  const aggNoTies = aggregateTiedCombinations(resultsNoTies);
  assert.strictEqual(aggNoTies.totalOccurrences, 1);
  assert.strictEqual(aggNoTies.message, 'Nessuna occorrenza con pattern in pareggio rilevata.');
  assert.deepStrictEqual(aggNoTies.tiedCombinations, []);
});

const messageQuery: PatternQuery = { lines: [], patternField: '@message' };
const apiQuery: PatternQuery = {
  lines: [
    'filter apigwId = "test-api"',
    'filter status >= 500',
    'fields concat(sourceIp, " - ", status, " - ", requestPath) as msg',
  ],
  patternField: 'msg',
};

test('buildPatternResolutionQuery retains the filters, keeps the windows and parses the selected field', () => {
  const windows = mockOccurrence.queryWindows;
  assert.equal(buildPatternResolutionQuery('Plain error', messageQuery, windows), null);

  for (const source of [
    messageQuery,
    apiQuery,
    { lines: ['filter pod_app = "test-pod"'], patternField: 'log' },
    { lines: ['filter @message like /ERROR|WARN/'], patternField: '`request-path`' },
  ]) {
    const result = buildPatternResolutionQuery('error <*>', source, windows);
    assert.ok(result);
    assert.equal(result.tokenCount, 1);
    assert.deepEqual(result.query.split('\n| '), [
      ...source.lines,
      composeWindowFilter(windows),
      `parse ${source.patternField} /^error (?<t0>.*?)$/`,
      'filter ispresent(t0)',
      'stats count_distinct(t0) as cd0, earliest(t0) as v0',
    ]);
  }
});

test('buildPatternResolutionQuery escapes literal punctuation and anchors the captures', () => {
  const literal = 'Error * (api/v1) ["a\'b"] | . + ? ^ $ \\';
  const result = buildPatternResolutionQuery(`${literal} <!<*>> in <*>`, messageQuery, mockOccurrence.queryWindows);
  assert.ok(result);
  assert.equal(result.tokenCount, 2);
  const parseLine = result.query.split('\n| ').find((line) => line.startsWith('parse '));
  assert.ok(parseLine);
  assert.ok(parseLine.includes('api\\/v1'));
  const regex = new RegExp(parseLine.slice('parse @message /'.length, -1));
  assert.deepEqual({ ...regex.exec(`${literal} <!a> in b`)?.groups }, { t0: 'a', t1: 'b' });
  assert.equal(regex.test(`prefix ${literal} <!a> in b`), false);
});

test('resolvePatternTokens restores stable values across occurrences and keeps the original query filters', async () => {
  const windows = [
    { start: new Date('2026-11-25T10:00:00Z'), end: new Date('2026-11-25T10:05:00Z') },
    { start: new Date('2026-11-25T11:00:00Z'), end: new Date('2026-11-25T11:05:00Z') },
  ];
  const occurrences = windows.map((window) => [window]);
  const logger = { warning: mock.fn<(message: string) => void>() };
  const queryWithStatistics = mock.fn(
    async (_groups: ReadonlyArray<string>, _query: string, { start }: AWSCloudWatchLogsTimeRange) =>
      Promise.resolve(
        logsResult([
          [
            { field: 'cd0', value: '2' },
            { field: 'v0', value: '10.0.0.1' },
            { field: 'cd1', value: '1' },
            { field: 'v1', value: '504' },
            { field: 'cd2', value: '1' },
            { field: 'v2', value: start.getTime() === windows[0]?.start.getTime() ? '/one' : '/two' },
          ],
        ]),
      ),
  );
  const service = { queryWithStatistics };
  assert.equal(
    await resolvePatternTokens(service, '/access', 'Plain error', occurrences, apiQuery, logger),
    'Plain error',
  );
  assert.equal(queryWithStatistics.mock.callCount(), 0);

  const pattern = '<*> - <*> - <*>';
  assert.equal(
    await resolvePatternTokens(service, '/access', pattern, occurrences, apiQuery, logger),
    '<*> - 504 - <*>',
  );
  assert.equal(queryWithStatistics.mock.callCount(), 2);
  for (const [index, call] of queryWithStatistics.mock.calls.entries()) {
    const [groups, query, window] = call.arguments;
    assert.deepEqual(groups, ['/access']);
    assert.deepEqual(window, windows[index]);
    assert.deepEqual(query.split('\n| ').slice(0, 4), [
      ...apiQuery.lines,
      composeWindowFilter(occurrences[index] ?? []),
    ]);
    assert.ok(query.includes('parse msg /^(?<t0>.*?)'));
  }
  assert.equal(logger.warning.mock.callCount(), 0);
});

test('resolvePatternTokens stops querying once every token is variable', async () => {
  const windows = [
    { start: new Date('2026-11-25T10:00:00Z'), end: new Date('2026-11-25T10:05:00Z') },
    { start: new Date('2026-11-25T11:00:00Z'), end: new Date('2026-11-25T11:05:00Z') },
  ];
  const logger = { warning: mock.fn<(message: string) => void>() };
  const queryWithStatistics = mock.fn(async () =>
    Promise.resolve(
      logsResult([
        [
          { field: 'cd0', value: '2' },
          { field: 'v0', value: 'a' },
        ],
      ]),
    ),
  );
  const result = await resolvePatternTokens(
    { queryWithStatistics },
    '/logs',
    'Code <*>',
    windows.map((window) => [window]),
    messageQuery,
    logger,
  );
  assert.equal(result, 'Code <*>');
  assert.equal(queryWithStatistics.mock.callCount(), 1);
});

test('resolvePatternTokens queries the envelope of an occurrence with several windows once', async () => {
  // The pattern appears only in the first window: the second, without its rows, does not block the resolution.
  const windows = [
    { start: new Date('2026-11-25T10:00:00Z'), end: new Date('2026-11-25T10:05:00Z') },
    { start: new Date('2026-11-25T10:10:00Z'), end: new Date('2026-11-25T10:15:00Z') },
  ];
  const queryWithStatistics = mock.fn(
    async (_groups: ReadonlyArray<string>, _query: string, _range: AWSCloudWatchLogsTimeRange) =>
      Promise.resolve(
        logsResult([
          [
            { field: 'cd0', value: '1' },
            { field: 'v0', value: '504' },
          ],
        ]),
      ),
  );
  const logger = { warning: mock.fn<(message: string) => void>() };
  const resolved = await resolvePatternTokens(
    { queryWithStatistics },
    '/logs',
    'Code <*>',
    [windows],
    messageQuery,
    logger,
  );
  assert.equal(resolved, 'Code 504');
  assert.equal(queryWithStatistics.mock.callCount(), 1);
  const [, query, range] = queryWithStatistics.mock.calls[0]?.arguments ?? [];
  assert.deepEqual(range, { start: windows[0]?.start, end: windows[1]?.end });
  assert.ok(query?.includes(composeWindowFilter(windows)));
});

test('resolvePatternTokens keeps the template if a window is empty or fails', async () => {
  const windows = [mockOccurrence.queryWindows];
  const logger = { warning: mock.fn<(message: string) => void>() };
  const failure = { queryWithStatistics: async () => Promise.reject(new Error('test query failure')) };
  const empty = { queryWithStatistics: async () => Promise.resolve(logsResult([])) };
  for (const service of [empty, failure]) {
    assert.equal(await resolvePatternTokens(service, '/logs', 'Code <*>', windows, messageQuery, logger), 'Code <*>');
  }
  assert.equal(logger.warning.mock.callCount(), 1);
  assert.match(logger.warning.mock.calls[0]?.arguments[0] ?? '', /test query failure/);
});

test('applyPatternResolutions maps patterns immutably', () => {
  const originalResults: OccurrenceQueryResult[] = [
    {
      occurrence: mockOccurrence,
      patterns: [
        { pattern: 'ERROR status <*> for endpoint <*>', ratio: 0.8, sampleCount: 80 },
        { pattern: 'Unchanged pattern', ratio: 0.2, sampleCount: 20 },
      ],
    },
  ];

  // Empty resolution map returns identical patterns without mutations
  const resEmptyMap = applyPatternResolutions(originalResults, new Map());
  assert.strictEqual(resEmptyMap.length, 1);
  assert.notStrictEqual(resEmptyMap, originalResults);
  assert.strictEqual(resEmptyMap[0]?.patterns[0]?.pattern, 'ERROR status <*> for endpoint <*>');

  // Map with replacement
  const map = new Map<string, string>([['ERROR status <*> for endpoint <*>', 'ERROR status 500 for endpoint <*>']]);
  const resApplied = applyPatternResolutions(originalResults, map);

  assert.strictEqual(resApplied.length, 1);
  assert.notStrictEqual(resApplied[0], originalResults[0]);
  assert.strictEqual(resApplied[0]?.patterns[0]?.pattern, 'ERROR status 500 for endpoint <*>');
  assert.strictEqual(resApplied[0]?.patterns[0]?.ratio, 0.8);
  assert.strictEqual(resApplied[0]?.patterns[0]?.sampleCount, 80);
  assert.strictEqual(resApplied[0]?.patterns[1]?.pattern, 'Unchanged pattern');

  // Ensure original array and objects are untouched
  assert.strictEqual(originalResults[0]?.patterns[0]?.pattern, 'ERROR status <*> for endpoint <*>');
});

test('queryPatternsForOccurrence reads every result page of the native pattern query', async () => {
  const queryWithStatistics = mock.fn(async () =>
    Promise.resolve(
      logsResult([
        [
          { field: '@pattern', value: 'Error <*>' },
          { field: '@ratio', value: '1' },
        ],
      ]),
    ),
  );
  const result = await queryPatternsForOccurrence({ queryWithStatistics }, '/logs', messageQuery, mockOccurrence);
  assert.deepEqual(queryWithStatistics.mock.calls[0]?.arguments, [
    ['/logs'],
    composePatternQuery(messageQuery, mockOccurrence.queryWindows),
    mockOccurrence.queryWindows[0],
    { paginateResults: true },
  ]);
  assert.equal(result.patterns[0]?.pattern, 'Error <*>');
});
