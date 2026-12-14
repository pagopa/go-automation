import type { AWSCloudWatchLogsTimeRange } from '@pagopa/go-aws/cloudwatch-logs/insights';
import { formatDuration } from '@pagopa/go-common/dates';

const SECOND_MS = 1000;

/**
 * Sorts half-open windows and merges those that overlap or touch.
 * @param windows - Windows in any order
 * @returns Sorted, disjoint windows
 */
export function mergeWindows(windows: ReadonlyArray<AWSCloudWatchLogsTimeRange>): AWSCloudWatchLogsTimeRange[] {
  const merged: AWSCloudWatchLogsTimeRange[] = [];
  for (const window of windows.toSorted((left, right) => left.start.getTime() - right.start.getTime())) {
    const last = merged.at(-1);
    if (last === undefined || window.start.getTime() > last.end.getTime()) {
      merged.push(window);
    } else if (window.end.getTime() > last.end.getTime()) {
      merged[merged.length - 1] = { start: last.start, end: window.end };
    }
  }
  return merged;
}

/**
 * Range passed to Logs Insights for sorted windows: from the first start, rounded down to the second, to the last
 * end, rounded up. Logs Insights takes whole seconds and includes both bounds, so the exact half-open windows are
 * enforced by a filter or by the reader.
 * @param windows - Sorted, non-empty windows
 * @returns Envelope with whole-second bounds
 */
export function toQueryRange(windows: ReadonlyArray<AWSCloudWatchLogsTimeRange>): AWSCloudWatchLogsTimeRange {
  const first = windows[0];
  const last = windows.at(-1);
  if (first === undefined || last === undefined) throw new Error('Nessuna finestra da interrogare.');
  return {
    start: new Date(Math.floor(first.start.getTime() / SECOND_MS) * SECOND_MS),
    end: new Date(Math.ceil(last.end.getTime() / SECOND_MS) * SECOND_MS),
  };
}

/**
 * Logs Insights command that keeps only the events inside the half-open windows.
 * @param windows - Windows to keep
 * @returns A `filter` command on the event time in milliseconds
 */
export function composeWindowFilter(windows: ReadonlyArray<AWSCloudWatchLogsTimeRange>): string {
  const clauses = windows.map(
    ({ start, end }) => `(toMillis(@timestamp) >= ${start.getTime()} and toMillis(@timestamp) < ${end.getTime()})`,
  );
  return `filter ${clauses.join(' or ')}`;
}

/**
 * Tells whether a time falls inside a half-open window.
 * @param time - Epoch milliseconds
 * @param window - Window to test
 * @returns True when start <= time < end
 */
export function isInWindow(time: number, { start, end }: AWSCloudWatchLogsTimeRange): boolean {
  return time >= start.getTime() && time < end.getTime();
}

/**
 * Total length of the windows, in milliseconds.
 * @param windows - Disjoint windows
 * @returns Sum of the window lengths
 */
export function windowsDurationMs(windows: ReadonlyArray<AWSCloudWatchLogsTimeRange>): number {
  return windows.reduce((total, { start, end }) => total + end.getTime() - start.getTime(), 0);
}

/**
 * Describes the windows of an occurrence for the log: the total duration and each window.
 * @param windows - Sorted, disjoint windows
 * @returns `finestra di 15 min: a -> b`, or `3 finestre, 15 min: a -> b, c -> d, e -> f`
 */
export function describeWindows(windows: ReadonlyArray<AWSCloudWatchLogsTimeRange>): string {
  const duration = formatDuration(windowsDurationMs(windows), 'it');
  const ranges = windows.map(({ start, end }) => `${start.toISOString()} -> ${end.toISOString()}`).join(', ');
  return windows.length === 1
    ? `finestra di ${duration}: ${ranges}`
    : `${windows.length} finestre, ${duration}: ${ranges}`;
}
