import { type AlarmHistoryItem } from '@pagopa/go-aws/cloudwatch-alarms';
import assert from 'node:assert/strict';
import test from 'node:test';
import type { AlarmOccurrence } from '../../types/AlarmOccurrence.js';
import { extractAlarmOccurrenceWindow, isStaticThresholdOperator, parseDateInput } from '../alarm-evaluator.js';

interface TestDatapoint {
  readonly timestamp: string;
  readonly value?: number;
}

interface ReasonData {
  readonly period?: number;
  readonly startDate?: string;
  readonly threshold?: number;
  readonly evaluatedDatapoints?: ReadonlyArray<TestDatapoint>;
}

function transition(reasonData: ReasonData | undefined, timestamp = '2026-11-01T12:30:00Z'): AlarmHistoryItem {
  return {
    AlarmName: 'test-alarm',
    Timestamp: new Date(timestamp),
    HistorySummary: 'Alarm updated from OK to ALARM',
    HistoryData: JSON.stringify({
      version: '1.0',
      oldState: { stateValue: 'OK' },
      newState: { stateValue: 'ALARM', ...(reasonData === undefined ? {} : { stateReasonData: reasonData }) },
    }),
  };
}

function windowsOf(occurrence: AlarmOccurrence | undefined): string[] {
  assert.ok(occurrence);
  return occurrence.queryWindows.map(({ start, end }) => `${start.toISOString()} -> ${end.toISOString()}`);
}

function datapoints(values: ReadonlyArray<readonly [string, number | undefined]>): TestDatapoint[] {
  return values.map(([time, value]) => ({
    timestamp: `2026-11-01T${time}:00.000+0000`,
    ...(value === undefined ? {} : { value }),
  }));
}

const GTE = 'GreaterThanOrEqualToThreshold';

test('parseDateInput parses ISO string, timestamp number and Date', () => {
  const iso = '2026-11-01T10:00:00.000Z';
  const expectedMs = new Date(iso).getTime();

  assert.strictEqual(parseDateInput(iso).getTime(), expectedMs);
  assert.strictEqual(parseDateInput(expectedMs).getTime(), expectedMs);
  // Seconds epoch
  assert.strictEqual(parseDateInput(Math.floor(expectedMs / 1000)).getTime(), Math.floor(expectedMs / 1000) * 1000);
});

test('three of twelve datapoints above the threshold merge into one window of their periods', () => {
  // Synthetic history consistent with the reason text "3 out of the last 12 datapoints [4.0 (20:28), 1.0 (20:23),
  // 2.0 (20:18)] were greater than or equal to the threshold (1.0)": the other nine are missing.
  const item = transition(
    {
      period: 300,
      startDate: '2026-11-26T19:33:00.000+0000',
      threshold: 1,
      evaluatedDatapoints: [
        { timestamp: '2026-11-26T20:28:00.000+0000', value: 4 },
        { timestamp: '2026-11-26T20:23:00.000+0000', value: 1 },
        { timestamp: '2026-11-26T20:18:00.000+0000', value: 2 },
        ...Array.from({ length: 9 }, (_, index) => ({
          timestamp: new Date(Date.parse('2026-11-26T19:33:00Z') + index * 300_000).toISOString(),
        })),
      ],
    },
    '2026-11-26T20:34:12Z',
  );

  const occurrence = extractAlarmOccurrenceWindow(item, 0, GTE);
  assert.deepStrictEqual(windowsOf(occurrence), ['2026-11-26T20:18:00.000Z -> 2026-11-26T20:33:00.000Z']);
  assert.strictEqual(occurrence?.evaluatingDatapointTimestamps.length, 12);
  assert.strictEqual(occurrence.historySummary, 'Alarm updated from OK to ALARM');
});

test('each datapoint above the threshold covers its own period, with periods of 60 and 300 seconds', () => {
  const fiveMinutes = transition({
    period: 300,
    threshold: 1,
    evaluatedDatapoints: datapoints([
      ['12:00', 5],
      ['12:05', 0],
      ['12:10', 5],
      ['12:15', 0],
      ['12:20', 5],
    ]),
  });
  assert.deepStrictEqual(windowsOf(extractAlarmOccurrenceWindow(fiveMinutes, 0, GTE)), [
    '2026-11-01T12:00:00.000Z -> 2026-11-01T12:05:00.000Z',
    '2026-11-01T12:10:00.000Z -> 2026-11-01T12:15:00.000Z',
    '2026-11-01T12:20:00.000Z -> 2026-11-01T12:25:00.000Z',
  ]);

  const oneMinute = transition({
    period: 60,
    threshold: 1,
    evaluatedDatapoints: datapoints([
      ['12:02', 3],
      ['12:03', 3],
      ['12:04', 0],
      ['12:05', 3],
      ['12:06', 0],
      ['12:07', 3],
    ]),
  });
  assert.deepStrictEqual(windowsOf(extractAlarmOccurrenceWindow(oneMinute, 0, GTE)), [
    '2026-11-01T12:02:00.000Z -> 2026-11-01T12:04:00.000Z',
    '2026-11-01T12:05:00.000Z -> 2026-11-01T12:06:00.000Z',
    '2026-11-01T12:07:00.000Z -> 2026-11-01T12:08:00.000Z',
  ]);
});

test('the extra seconds widen each window before merging', () => {
  const item = transition({
    period: 60,
    threshold: 1,
    evaluatedDatapoints: datapoints([
      ['12:00', 3],
      ['12:01', 0],
      ['12:02', 3],
      ['12:03', 0],
      ['12:04', 0],
      ['12:05', 3],
    ]),
  });
  // A 30 s margin closes the one-minute gap between 12:01 and 12:02, not the two-minute gap before 12:05.
  assert.deepStrictEqual(windowsOf(extractAlarmOccurrenceWindow(item, 30, GTE)), [
    '2026-11-01T11:59:30.000Z -> 2026-11-01T12:03:30.000Z',
    '2026-11-01T12:04:30.000Z -> 2026-11-01T12:06:30.000Z',
  ]);
});

test('each static operator compares the value with the threshold, equality included', () => {
  const item = transition({
    period: 60,
    threshold: 5,
    evaluatedDatapoints: datapoints([
      ['12:00', 4],
      ['12:02', 5],
      ['12:04', 6],
    ]),
  });
  const cases: ReadonlyArray<readonly [string, ReadonlyArray<string>]> = [
    ['GreaterThanOrEqualToThreshold', ['12:02', '12:04']],
    ['GreaterThanThreshold', ['12:04']],
    ['LessThanThreshold', ['12:00']],
    ['LessThanOrEqualToThreshold', ['12:00', '12:02']],
  ];
  for (const [operator, starts] of cases) {
    const occurrence = extractAlarmOccurrenceWindow(item, 0, operator);
    assert.deepStrictEqual(
      occurrence?.queryWindows.map(({ start }) => start.toISOString().slice(11, 16)),
      starts,
      operator,
    );
    assert.strictEqual(isStaticThresholdOperator(operator), true);
  }
});

test('a datapoint without a value is never selected', () => {
  const item = transition({
    period: 60,
    threshold: 1,
    evaluatedDatapoints: datapoints([
      ['12:00', undefined],
      ['12:02', 3],
    ]),
  });
  assert.deepStrictEqual(windowsOf(extractAlarmOccurrenceWindow(item, 0, GTE)), [
    '2026-11-01T12:02:00.000Z -> 2026-11-01T12:03:00.000Z',
  ]);
  // Without an operator the fallback uses the datapoints with a value, still not the one without.
  assert.deepStrictEqual(windowsOf(extractAlarmOccurrenceWindow(item)), [
    '2026-11-01T12:02:00.000Z -> 2026-11-01T12:03:00.000Z',
  ]);
});

test('without a usable operator or a breaching datapoint every datapoint with a value is used', () => {
  const item = transition({
    period: 60,
    threshold: 10,
    evaluatedDatapoints: datapoints([
      ['12:00', 3],
      ['12:01', 4],
      ['12:03', undefined],
    ]),
  });
  const expected = ['2026-11-01T12:00:00.000Z -> 2026-11-01T12:02:00.000Z'];
  assert.deepStrictEqual(
    windowsOf(extractAlarmOccurrenceWindow(item, 0, 'LessThanLowerOrGreaterThanUpperThreshold')),
    expected,
  );
  assert.deepStrictEqual(windowsOf(extractAlarmOccurrenceWindow(item)), expected);
  assert.deepStrictEqual(windowsOf(extractAlarmOccurrenceWindow(item, 0, GTE)), expected, 'no datapoint above 10');
  assert.strictEqual(isStaticThresholdOperator('LessThanLowerOrGreaterThanUpperThreshold'), false);
  assert.strictEqual(isStaticThresholdOperator(undefined), false);
});

test('without datapoints with a value the window runs from the evaluation start to the transition', () => {
  const withoutValues = transition({
    period: 300,
    startDate: '2026-11-01T12:05:00.000+0000',
    threshold: 1,
    evaluatedDatapoints: datapoints([
      ['12:05', undefined],
      ['12:10', undefined],
    ]),
  });
  assert.deepStrictEqual(windowsOf(extractAlarmOccurrenceWindow(withoutValues, 10, GTE)), [
    '2026-11-01T12:04:50.000Z -> 2026-11-01T12:30:10.000Z',
  ]);

  const withoutDatapoints = transition({ period: 300, startDate: '2026-11-01T12:05:00.000+0000' });
  assert.deepStrictEqual(windowsOf(extractAlarmOccurrenceWindow(withoutDatapoints, 0, GTE)), [
    '2026-11-01T12:05:00.000Z -> 2026-11-01T12:30:00.000Z',
  ]);

  // Without reason data, one period before the transition, as before.
  assert.deepStrictEqual(windowsOf(extractAlarmOccurrenceWindow(transition(undefined), 0, GTE)), [
    '2026-11-01T12:29:00.000Z -> 2026-11-01T12:30:00.000Z',
  ]);
});

test('missing or malformed history data yields no occurrence', () => {
  assert.strictEqual(extractAlarmOccurrenceWindow({ AlarmName: 'test-alarm' }), undefined);
  assert.strictEqual(extractAlarmOccurrenceWindow({ AlarmName: 'test-alarm', HistoryData: '{invalid' }), undefined);
});
