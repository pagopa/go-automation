import type { GOScript } from '@go-automation/go-script';
import { GOTableFormatter, stripAnsi } from '@pagopa/go-common/render';
import assert from 'node:assert/strict';
import test from 'node:test';
import { buildOccurrenceAnalyses, printOccurrences, totalDurationSeconds } from '../reports/occurrenceAnalysis.js';
import { alarmOccurrence } from './logFixtures.js';
import { sampleReports } from './reportFixtures.js';

test('lists each occurrence with its windows and the duration they cover, cache or rows aside', () => {
  const single = alarmOccurrence();
  const padded = {
    ...alarmOccurrence('2026-11-25T14:00:00.000Z'),
    queryWindows: [
      { start: new Date('2026-11-25T13:49:30.000Z'), end: new Date('2026-11-25T13:55:30.000Z') },
      { start: new Date('2026-11-25T13:59:30.000Z'), end: new Date('2026-11-25T14:05:30.000Z') },
    ],
  };
  const occurrences = buildOccurrenceAnalyses([
    { occurrence: single, patterns: [] },
    { occurrence: padded, patterns: [{ pattern: 'error', sampleCount: 3, ratio: 1 }] },
  ]);
  assert.deepEqual(occurrences, [
    {
      timestamp: '2026-11-25T13:14:15.000Z',
      windows: [{ start: '2026-11-25T13:13:15.000Z', end: '2026-11-25T13:15:15.000Z' }],
      durationSeconds: 120,
    },
    {
      timestamp: '2026-11-25T14:00:00.000Z',
      windows: [
        { start: '2026-11-25T13:49:30.000Z', end: '2026-11-25T13:55:30.000Z' },
        { start: '2026-11-25T13:59:30.000Z', end: '2026-11-25T14:05:30.000Z' },
      ],
      durationSeconds: 720,
    },
  ]);
  assert.equal(totalDurationSeconds(occurrences), 840);
  assert.deepEqual(buildOccurrenceAnalyses([]), []);
});

test('prints one table row per window with whole bounds, and nothing without occurrences', () => {
  const lines: string[] = [];
  const script = {
    logger: {
      section: (message: string) => lines.push(message),
      info: (message: string) => lines.push(message),
      newline: () => undefined,
      simpleTable: (rows: Record<string, unknown>[], options?: { maxColumnWidth?: number }) => {
        const columns = Object.keys(rows[0] ?? {}).map((key) => ({ header: key, key }));
        const formatter = new GOTableFormatter({ columns, data: rows, ...options, style: { colors: false } });
        lines.push(stripAnsi(formatter.format()));
      },
    },
  } as unknown as GOScript;

  printOccurrences(script, sampleReports().dominantReport.occurrences);
  const output = lines.join('\n');
  assert.match(output, /│ 1 +│ 2026-11-22 10:15:00 +│ 2026-11-22 10:00:00 → 2026-11-22 10:05:00 +│ 10 min +│/);
  assert.match(output, /│ +│ +│ 2026-11-22 10:10:00 → 2026-11-22 10:15:00 +│ +│/);
  assert.ok(output.includes('Durata totale analizzata: 10 min'));

  lines.length = 0;
  printOccurrences(script, []);
  assert.deepEqual(lines, []);
});
