import { readRowField, type AWSCloudWatchLogsQueryService } from '@pagopa/go-aws/cloudwatch-logs/insights';
import type { GOLogger } from '@pagopa/go-common/logging';
import type { AlarmLogRow } from '../types/AlarmLogRow.js';
import type { LogCacheEntry } from '../types/LogCacheEntry.js';
import type { OccurrenceLogRead } from '../types/OccurrenceLogRead.js';
import type { AlarmOccurrence } from '../types/PatternTypes.js';
import { compareLogRows } from './drain-patterns.js';
import { LOG_TEXT_FIELD, MAX_LOG_ROWS_PER_OCCURRENCE } from './query-templates.js';

const LOGS_TIMESTAMP_WITHOUT_ZONE = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(?:$|\.\d{1,9}$)/;

/**
 * Downloads one page of log events for an occurrence, keeps the record pointers and sorts the rows for training.
 * @param logsService - Logs Insights reader
 * @param logGroup - Group to search
 * @param query - Query that projects the text and applies the per-occurrence limit
 * @param occurrence - Occurrence and evaluation window
 * @param logger - Logger for truncation warnings
 * @returns Rows sorted as Drain expects, actual response size and scan statistics
 */
export async function readLogsForOccurrence(
  logsService: Pick<AWSCloudWatchLogsQueryService, 'queryWithStatistics'>,
  logGroup: string,
  query: string,
  occurrence: AlarmOccurrence,
  logger: Pick<GOLogger, 'warning'>,
): Promise<OccurrenceLogRead> {
  const { rows, statistics, queryExecutions } = await logsService.queryWithStatistics(
    [logGroup],
    query,
    { start: occurrence.queryStartTime, end: occurrence.queryEndTime },
    { paginateResults: false },
  );
  // Above the cap, or with pages left unread, the downloaded rows are only part of the matching events.
  const truncated =
    statistics.recordsMatched > MAX_LOG_ROWS_PER_OCCURRENCE ||
    queryExecutions.some((execution) => execution.unreadPages !== undefined);
  warnIfTruncated(logger, occurrence, {
    truncated,
    recordsMatched: statistics.recordsMatched,
    rowsReceived: rows.length,
  });

  const events: AlarmLogRow[] = [];
  for (const row of rows) {
    const text = readRowField(row, LOG_TEXT_FIELD);
    if (text === undefined) continue;
    events.push({
      text,
      timestamp: readTimestamp(readRowField(row, '@timestamp'), occurrence.timestamp.getTime()),
      pointer: readRowField(row, '@ptr'),
    });
  }
  return { occurrence, rows: events.toSorted(compareLogRows), rowsReceived: rows.length, truncated, statistics };
}

/**
 * Warns when the downloaded rows are only part of the events matched by the query.
 * @param logger - Logger for the warning
 * @param occurrence - Occurrence that was read
 * @param read - Truncation state, events matched and rows returned by the query
 * @param source - Optional note on where the rows come from
 */
export function warnIfTruncated(
  logger: Pick<GOLogger, 'warning'>,
  occurrence: AlarmOccurrence,
  { truncated, recordsMatched, rowsReceived }: Pick<LogCacheEntry, 'truncated' | 'recordsMatched' | 'rowsReceived'>,
  source = '',
): void {
  if (!truncated) return;
  logger.warning(
    `Lettura troncata per l'occorrenza ${occurrence.timestamp.toISOString()}: ${recordsMatched} righe corrispondenti, ${rowsReceived} scaricate${source}.`,
  );
}

function readTimestamp(value: string | undefined, fallback: number): number {
  if (value === undefined) return fallback;
  const iso = LOGS_TIMESTAMP_WITHOUT_ZONE.test(value) ? `${value.replace(' ', 'T')}Z` : value;
  const timestamp = Date.parse(iso);
  return Number.isNaN(timestamp) ? fallback : timestamp;
}
