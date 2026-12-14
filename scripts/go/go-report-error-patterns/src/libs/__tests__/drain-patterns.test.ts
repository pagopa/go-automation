import assert from 'node:assert/strict';
import test from 'node:test';
import type { AlarmLogRow } from '../../types/AlarmLogRow.js';
import type { OccurrenceRowSource } from '../../types/OccurrenceRowSource.js';
import type { AlarmOccurrence } from '../../types/AlarmOccurrence.js';
import type { OccurrenceQueryResult } from '../../types/PatternTypes.js';
import { buildDrainPatterns, buildTemplateRegex, compareLogRows, StableTokenTracker } from '../drain-patterns.js';
import { extractDominantPattern, extractTiedPatterns } from '../pattern-analyzer.js';
import { alarmOccurrence } from './logFixtures.js';

const firstOccurrence = alarmOccurrence();
const secondOccurrence = alarmOccurrence('2026-11-25T13:15:15Z');
const uuidA = '550e8400-e29b-41d4-a716-446655440000';
const uuidB = '550e8400-f29b-41d4-a716-446655440001';
const constantUuid = '6f1c2a9e-4b7d-4e2a-9c3f-1a2b3c4d5e6f';

function row(text: string, pointer?: string, timestamp = firstOccurrence.timestamp.getTime()): AlarmLogRow {
  return { text, pointer, timestamp };
}

function source(occurrence: AlarmOccurrence, rows: ReadonlyArray<AlarmLogRow>): OccurrenceRowSource {
  const sorted = [...rows].sort(compareLogRows);
  return {
    occurrence,
    // eslint-disable-next-line @typescript-eslint/require-await
    rows: async function* () {
      yield* sorted;
    },
  };
}

async function drain(
  occurrences: ReadonlyArray<{ readonly occurrence: AlarmOccurrence; readonly rows: ReadonlyArray<AlarmLogRow> }>,
  resolveStaticTokens: boolean,
): Promise<ReadonlyArray<OccurrenceQueryResult>> {
  return buildDrainPatterns(
    occurrences.map(({ occurrence, rows }) => source(occurrence, rows)),
    resolveStaticTokens,
  );
}

test('buildTemplateRegex escapes literals and captures whole typed values inside a token', () => {
  const { regex, tokenCount } = buildTemplateRegex('error * (api/v1) [a] | . + ? ^ $ \\ <*> <UUID>-<UUID>-<HEX>');
  assert.equal(tokenCount, 4);
  const match = regex.exec(`   error\t* (api/v1) [a] | . + ? ^ $ \\ variable ${uuidA}-${constantUuid}-0X1f3a  `);
  assert.deepEqual(match?.slice(1), ['variable', uuidA, constantUuid, '0X1f3a']);
  assert.equal(buildTemplateRegex('code=<HEX>').regex.test('code=0x1f3aG'), false);
  assert.equal(buildTemplateRegex('id=<UUID>').regex.test(`id=${uuidA.replaceAll('-', '')}`), true);
  assert.equal(buildTemplateRegex('prefix<*>suffix').regex.test('prefix<*>suffix'), true);
});

test('restores a complete UUID only when that capture is stable across occurrences', async () => {
  const first = row(`error ids ${uuidA}-${constantUuid}`, 'event-a');
  const second = row(`error ids ${uuidB}-${constantUuid}`, 'event-b');
  const occurrences = [
    { occurrence: firstOccurrence, rows: [first] },
    { occurrence: secondOccurrence, rows: [second] },
  ];
  const resolved = await drain(occurrences, true);
  for (const result of resolved) {
    assert.deepEqual(result.patterns, [{ pattern: `error ids <UUID>-${constantUuid}`, ratio: 1, sampleCount: 1 }]);
  }
  assert.equal((await drain(occurrences, false))[0]?.patterns[0]?.pattern, 'error ids <UUID>-<UUID>');

  const tracker = new StableTokenTracker('error ids <UUID>-<UUID>');
  tracker.add(first);
  tracker.add(second);
  assert.equal(tracker.tokenCount, 2);
  assert.deepEqual([...tracker.stableTokens()], [[1, constantUuid]]);
  assert.equal(tracker.resolve(), `error ids <UUID>-${constantUuid}`);
  tracker.add(row('error ids invalid', 'event-c'));
  assert.equal(tracker.stableTokens().size, 0);
});

test('overlapping windows count a shared record only once towards stability', async () => {
  const event = row(`error tenant ${uuidA}`, 'shared-event');
  const otherEvent = row(event.text, 'distinct-event');
  const repeated = [
    { occurrence: firstOccurrence, rows: [event] },
    { occurrence: secondOccurrence, rows: [event] },
  ];
  assert.deepEqual(
    (await drain(repeated, true)).map(({ patterns }) => patterns),
    [
      [{ pattern: 'error tenant <UUID>', ratio: 1, sampleCount: 1 }],
      [{ pattern: 'error tenant <UUID>', ratio: 1, sampleCount: 1 }],
    ],
  );
  const distinct = [
    { occurrence: firstOccurrence, rows: [event, otherEvent] },
    { occurrence: secondOccurrence, rows: [event] },
  ];
  assert.equal((await drain(distinct, true))[0]?.patterns[0]?.pattern, event.text);
  const missingPointer = [{ occurrence: firstOccurrence, rows: [event, row(event.text)] }];
  assert.equal((await drain(missingPointer, true))[0]?.patterns[0]?.pattern, 'error tenant <UUID>');
});

test('same-timestamp permutations produce identical counts, dominant patterns and ties', async () => {
  const a = row('error db link lost', 'a');
  const b = row('error ui link reset', 'b');
  const c = row('error ui cache full', 'c');
  const permutations = [
    [a, b, c],
    [a, c, b],
    [b, a, c],
    [b, c, a],
    [c, a, b],
    [c, b, a],
  ];
  const expected = await drain([{ occurrence: firstOccurrence, rows: [a, b, c] }], true);
  for (const rows of permutations) {
    assert.deepEqual(await drain([{ occurrence: firstOccurrence, rows }], true), expected);
  }
  const result = expected[0];
  assert.ok(result);
  assert.deepEqual(extractDominantPattern(result), { pattern: 'error <*> link <*>', ratio: 2 / 3, sampleCount: 2 });
  assert.equal(
    result.patterns.reduce((sum, item) => sum + Number(item.ratio), 0),
    1,
  );

  const ties = (await drain([{ occurrence: firstOccurrence, rows: [c, a] }], true))[0];
  assert.ok(ties);
  assert.deepEqual(ties, (await drain([{ occurrence: firstOccurrence, rows: [a, c] }], true))[0]);
  assert.equal(extractDominantPattern(ties)?.pattern, a.text);
  assert.equal(extractTiedPatterns(ties).length, 2);
});

test('uses just UUID and HEX masks and lets Drain generalize varying numbers', async () => {
  const rows = [
    row('timeout 10.0.0.1 3000'),
    row('timeout 10.0.0.1 5000'),
    row(`received /tenant/${uuidB.replaceAll('-', '')} flags=0x1f3a v1 deadbeef`),
  ];
  const result = (await drain([{ occurrence: firstOccurrence, rows }], false))[0];
  assert.deepEqual(result?.patterns, [
    { pattern: 'received /tenant/<UUID> flags=<HEX> v1 deadbeef', sampleCount: 1, ratio: 1 / 3 },
    { pattern: 'timeout 10.0.0.1 <*>', sampleCount: 2, ratio: 2 / 3 },
  ]);
});

test('merges sorted sources in the global training order and reads them again only to resolve tokens', async () => {
  const time = firstOccurrence.timestamp.getTime();
  const firstRows = [row('error db link lost', 'a', time), row('error ui link reset', 'b', time + 1)];
  const secondRows = [row('error ui cache full', 'c', time), row('error db link lost', 'd', time + 1)];
  let reads = 0;
  const counted = (occurrence: AlarmOccurrence, rows: ReadonlyArray<AlarmLogRow>): OccurrenceRowSource => {
    const inner = source(occurrence, rows);
    return {
      occurrence,
      rows: () => {
        reads++;
        return inner.rows();
      },
    };
  };
  const sources = [counted(firstOccurrence, firstRows), counted(secondOccurrence, secondRows)];

  const merged = await buildDrainPatterns(sources, true);
  assert.equal(reads, 4);
  const single = await drain([{ occurrence: firstOccurrence, rows: [...firstRows, ...secondRows] }], true);
  assert.deepEqual(
    new Set(merged.flatMap(({ patterns }) => patterns.map(({ pattern }) => pattern))),
    new Set(single[0]?.patterns.map(({ pattern }) => pattern)),
  );
  assert.deepEqual(
    merged.map(({ patterns }) => patterns.map(({ pattern, sampleCount }) => [pattern, sampleCount])),
    [
      [['error <*> link <*>', 2]],
      [
        ['error <*> link <*>', 1],
        ['error ui cache full', 1],
      ],
    ],
  );

  reads = 0;
  await buildDrainPatterns(sources, false);
  assert.equal(reads, 2);
});

test('opens a source only when the merge reaches its window and closes every stream on failure', async () => {
  let open = 0;
  let maxOpen = 0;
  const tracked = (
    occurrence: AlarmOccurrence,
    rows: ReadonlyArray<AlarmLogRow>,
    fail = false,
  ): OccurrenceRowSource => ({
    occurrence,
    rows: async function* () {
      open++;
      maxOpen = Math.max(maxOpen, open);
      try {
        if (fail) throw new Error('unreadable cache file');
        yield* rows;
        await Promise.resolve();
      } finally {
        open--;
      }
    },
  });
  const occurrences = ['2026-11-25T10:00:00Z', '2026-11-25T11:00:00Z', '2026-11-25T12:00:00Z'].map((timestamp) =>
    alarmOccurrence(timestamp),
  );
  const sources = occurrences.map((occurrence, index) =>
    tracked(occurrence, [row(`error ${index}`, `p${index}`, occurrence.timestamp.getTime())]),
  );
  const sequential = await buildDrainPatterns(sources.toReversed(), false);
  assert.equal(maxOpen, 1);
  assert.equal(open, 0);
  assert.deepEqual(
    sequential.map(({ patterns }) => patterns.length),
    [1, 1, 1],
  );

  const overlapping = [
    tracked(firstOccurrence, [row('error a', 'a'), row('error b', 'b', firstOccurrence.timestamp.getTime() + 1)]),
    tracked(secondOccurrence, [row('error c', 'c', secondOccurrence.timestamp.getTime())]),
    tracked(secondOccurrence, [], true),
  ];
  await assert.rejects(buildDrainPatterns(overlapping, false), /unreadable cache file/);
  assert.equal(open, 0);
});

test('opens a source only when the merge reaches the start of its first window', async () => {
  let open = 0;
  let maxOpen = 0;
  const occurrence = (...starts: ReadonlyArray<number>): AlarmOccurrence => ({
    timestamp: new Date((starts.at(-1) ?? 0) + 60_000),
    queryWindows: starts.map((start) => ({ start: new Date(start), end: new Date(start + 1_000) })),
    evaluatingDatapointTimestamps: [],
  });
  const tracked = (source: AlarmOccurrence, rows: ReadonlyArray<AlarmLogRow>): OccurrenceRowSource => ({
    occurrence: source,
    rows: async function* () {
      open++;
      maxOpen = Math.max(maxOpen, open);
      try {
        yield* rows;
        await Promise.resolve();
      } finally {
        open--;
      }
    },
  });
  // The first occurrence ends before the second starts: one stream at a time.
  await buildDrainPatterns(
    [
      tracked(occurrence(1_000), [row('error a', 'a', 1_200)]),
      tracked(occurrence(5_000), [row('error b', 'b', 5_100)]),
    ],
    false,
  );
  assert.equal(maxOpen, 1);

  // An occurrence with two windows stays open across its gap, where the other occurrence starts.
  maxOpen = 0;
  const results = await buildDrainPatterns(
    [
      tracked(occurrence(1_000, 9_000), [row('error a', 'a', 1_200), row('error a', 'c', 9_100)]),
      tracked(occurrence(5_000), [row('error b', 'b', 5_100)]),
    ],
    false,
  );
  assert.equal(maxOpen, 2);
  assert.deepEqual(
    results.map(({ patterns }) => patterns.map(({ sampleCount }) => sampleCount)),
    [[2], [1]],
  );
});
