import type { AlarmHistoryItem } from '@pagopa/go-aws/cloudwatch-alarms';
import type { AWSCloudWatchLogsTimeRange } from '@pagopa/go-aws/cloudwatch-logs/insights';
import type { AlarmOccurrence } from '../types/AlarmOccurrence.js';
import { mergeWindows } from './occurrence-windows.js';

interface RawDatapoint {
  readonly timestamp?: string | undefined;
  readonly value?: number | undefined;
}

interface RawHistoryData {
  readonly newState?: {
    readonly stateReasonData?: {
      readonly period?: number;
      readonly startDate?: string;
      readonly threshold?: number;
      readonly evaluatedDatapoints?: ReadonlyArray<RawDatapoint>;
    };
  };
}

interface Datapoint {
  readonly timestamp: Date;
  readonly value?: number;
}

const BREACHES: ReadonlyMap<string, (value: number, threshold: number) => boolean> = new Map([
  ['GreaterThanOrEqualToThreshold', (value: number, threshold: number) => value >= threshold],
  ['GreaterThanThreshold', (value: number, threshold: number) => value > threshold],
  ['LessThanThreshold', (value: number, threshold: number) => value < threshold],
  ['LessThanOrEqualToThreshold', (value: number, threshold: number) => value <= threshold],
]);

/**
 * Parses an ISO string, timestamp number or date into a valid Date object.
 */
export function parseDateInput(value: string | number | Date): Date {
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) {
      throw new Error(`Invalid Date object provided: ${value.toString()}`);
    }
    return value;
  }

  if (typeof value === 'number') {
    // If value is seconds (10 digits), convert to ms
    const ms = value < 100_000_000_000 ? value * 1000 : value;
    const date = new Date(ms);
    if (Number.isNaN(date.getTime())) {
      throw new Error(`Invalid numeric timestamp provided: ${value}`);
    }
    return date;
  }

  const numeric = Number(value);
  if (!Number.isNaN(numeric) && value.trim() !== '') {
    return parseDateInput(numeric);
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new Error(`Invalid date string format: "${value}"`);
  }
  return date;
}

/**
 * Tells whether a comparison operator has a static threshold that the datapoint values can be compared with.
 * @param operator - Comparison operator of the alarm
 * @returns True for the four static threshold operators
 */
export function isStaticThresholdOperator(operator: string | undefined): boolean {
  return operator !== undefined && BREACHES.has(operator);
}

/**
 * Computes the half-open log windows of an OK-to-ALARM transition: the period of each datapoint that breached the
 * threshold, widened by the extra seconds on both sides, sorted and merged when they overlap or touch.
 *
 * Without a static operator or a threshold, or when no datapoint breached it, every evaluated datapoint with a
 * value is used. Without any datapoint with a value, the window runs from the evaluation start (or one period
 * before the transition) to the transition.
 *
 * @param item - The alarm history item containing transition data
 * @param timeWindowExtraSeconds - Extra seconds to pad before and after each window
 * @param comparisonOperator - Comparison operator of the alarm, if known
 * @returns The occurrence with its windows, or undefined when the history data is missing or not JSON
 */
export function extractAlarmOccurrenceWindow(
  item: AlarmHistoryItem,
  timeWindowExtraSeconds = 0,
  comparisonOperator?: string,
): AlarmOccurrence | undefined {
  if (!item.HistoryData) {
    return undefined;
  }

  let parsed: RawHistoryData;
  try {
    parsed = JSON.parse(item.HistoryData) as RawHistoryData;
  } catch {
    return undefined;
  }

  const itemTimestamp = item.Timestamp ?? new Date();
  const paddingMs = Math.max(timeWindowExtraSeconds, 0) * 1000;
  // DescribeAlarmHistory: each evaluated datapoint is stamped with the start of its period.
  const reasonData = parsed.newState?.stateReasonData ?? {};
  const periodMs = (reasonData.period ?? 60) * 1000;
  const datapoints = parseDatapoints(reasonData.evaluatedDatapoints ?? []);
  const withValue = datapoints.filter((datapoint) => datapoint.value !== undefined);
  const breach = comparisonOperator === undefined ? undefined : BREACHES.get(comparisonOperator);
  const { threshold } = reasonData;
  const breaching =
    breach === undefined || typeof threshold !== 'number'
      ? []
      : withValue.filter(({ value }) => value !== undefined && breach(value, threshold));
  const selected = breaching.length > 0 ? breaching : withValue;

  let windows: AWSCloudWatchLogsTimeRange[];
  if (selected.length > 0) {
    windows = selected.map(({ timestamp }) => ({
      start: new Date(timestamp.getTime() - paddingMs),
      end: new Date(timestamp.getTime() + periodMs + paddingMs),
    }));
  } else {
    const [evaluationStart] = parseDatapoints([{ timestamp: reasonData.startDate }]);
    windows = [
      {
        start: new Date((evaluationStart?.timestamp.getTime() ?? itemTimestamp.getTime() - periodMs) - paddingMs),
        end: new Date(itemTimestamp.getTime() + paddingMs),
      },
    ];
  }

  return {
    timestamp: itemTimestamp,
    historySummary: item.HistorySummary,
    queryWindows: mergeWindows(windows),
    evaluatingDatapointTimestamps: datapoints.map(({ timestamp }) => timestamp),
  };
}

/**
 * Parses the datapoints, skipping missing or malformed timestamps, in ascending order.
 */
function parseDatapoints(datapoints: ReadonlyArray<RawDatapoint>): Datapoint[] {
  const parsed: Datapoint[] = [];
  for (const { timestamp, value } of datapoints) {
    if (!timestamp) continue;
    try {
      const date = parseDateInput(timestamp);
      parsed.push(
        typeof value === 'number' && Number.isFinite(value) ? { timestamp: date, value } : { timestamp: date },
      );
    } catch {
      // ignore malformed timestamp
    }
  }
  return parsed.sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());
}
