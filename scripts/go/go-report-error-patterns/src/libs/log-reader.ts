import {
  readRowField,
  type AWSCloudWatchLogsQueryService,
  type AWSCloudWatchLogsTimeRange,
} from '@pagopa/go-aws/cloudwatch-logs/insights';
import type { GOLogger } from '@pagopa/go-common/logging';
import type { AlarmLogRow } from '../types/AlarmLogRow.js';
import type { LogCacheEntry } from '../types/LogCacheEntry.js';
import type { OccurrenceLogRead } from '../types/OccurrenceLogRead.js';
import type { AlarmOccurrence } from '../types/AlarmOccurrence.js';
import { compareLogRows } from './drain-patterns.js';
import { isInWindow, toQueryRange } from './occurrence-windows.js';
import { LOG_TEXT_FIELD, MAX_LOG_ROWS_PER_READ } from './query-templates.js';

const LOGS_TIMESTAMP_WITHOUT_ZONE = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(?:$|\.\d{1,9}$)/;

/**
 * Downloads one page of log events for one window of an occurrence, keeps the record pointers and sorts the rows
 * for training. Events outside the half-open window are dropped; events without a valid time take its start.
 * @param logsService - Logs Insights reader
 * @param logGroup - Group to search
 * @param query - Query that projects the text and applies the per-read limit
 * @param occurrence - Occurrence the window belongs to
 * @param window - Window to read
 * @param logger - Logger for truncation warnings
 * @returns Rows sorted as Drain expects, actual response size and scan statistics
 */
export async function readLogsForWindow(
  logsService: Pick<AWSCloudWatchLogsQueryService, 'queryWithStatistics'>,
  logGroup: string,
  query: string,
  occurrence: AlarmOccurrence,
  window: AWSCloudWatchLogsTimeRange,
  logger: Pick<GOLogger, 'warning'>,
): Promise<OccurrenceLogRead> {
  const { rows, statistics, queryExecutions } = await logsService.queryWithStatistics(
    [logGroup],
    query,
    toQueryRange([window]),
    { paginateResults: false },
  );
  // Above the cap, or with pages left unread, the downloaded rows are only part of the matching events.
  const truncated =
    statistics.recordsMatched > MAX_LOG_ROWS_PER_READ ||
    queryExecutions.some((execution) => execution.unreadPages !== undefined);
  warnIfTruncated(logger, occurrence, window, {
    truncated,
    recordsMatched: statistics.recordsMatched,
    rowsReceived: rows.length,
  });

  const events: AlarmLogRow[] = [];
  for (const row of rows) {
    const text = readRowField(row, LOG_TEXT_FIELD);
    if (text === undefined) continue;
    const timestamp = readTimestamp(readRowField(row, '@timestamp'), window.start.getTime());
    if (!isInWindow(timestamp, window)) continue;
    events.push({ text, timestamp, pointer: readRowField(row, '@ptr') });
  }
  return { occurrence, rows: events.toSorted(compareLogRows), rowsReceived: rows.length, truncated, statistics };
}

/**
 * Warns when the downloaded rows are only part of the events matched by the query.
 * @param logger - Logger for the warning
 * @param occurrence - Occurrence that was read
 * @param window - Window that was read
 * @param read - Truncation state, events matched and rows returned by the query
 * @param source - Optional note on where the rows come from
 */
export function warnIfTruncated(
  logger: Pick<GOLogger, 'warning'>,
  occurrence: AlarmOccurrence,
  window: AWSCloudWatchLogsTimeRange,
  { truncated, recordsMatched, rowsReceived }: Pick<LogCacheEntry, 'truncated' | 'recordsMatched' | 'rowsReceived'>,
  source = '',
): void {
  if (!truncated) return;
  logger.warning(
    `Lettura troncata per l'occorrenza ${occurrence.timestamp.toISOString()} (finestra ${window.start.toISOString()} -> ${window.end.toISOString()}): ${recordsMatched} righe corrispondenti, ${rowsReceived} scaricate${source}.`,
  );
}

function readTimestamp(value: string | undefined, fallback: number): number {
  if (value === undefined) return fallback;
  const iso = LOGS_TIMESTAMP_WITHOUT_ZONE.test(value) ? `${value.replace(' ', 'T')}Z` : value;
  const timestamp = Date.parse(iso);
  return Number.isNaN(timestamp) ? fallback : timestamp;
}
