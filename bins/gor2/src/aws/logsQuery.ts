import type { QueryCompleteness } from '../types/QueryCompleteness.js';

const LIMIT = /(?:^|\|)\s*limit\s+(\d+)\b/gi;
const STATS = /(?:^|\|)\s*stats\b/i;

/**
 * Says whether a Logs Insights result may be cut: rows at the declared limit, or fewer rows than matched records on a
 * query that does not aggregate. An empty result is complete but proves nothing about a recovery.
 *
 * @param query - The query text
 * @param rows - Rows returned
 * @param recordsMatched - Records matched, from the statistics
 * @param unreadPages - Whether some result pages were left unread
 * @returns The completeness
 */
export function queryCompleteness(
  query: string,
  rows: number,
  recordsMatched: number,
  unreadPages: boolean,
): QueryCompleteness {
  const limits = [...query.matchAll(LIMIT)];
  const last = limits[limits.length - 1]?.[1];
  const declaredLimit = last === undefined ? undefined : Number(last);
  const aggregates = STATS.test(query);
  const potentiallyTruncated =
    unreadPages || (declaredLimit !== undefined && rows >= declaredLimit) || (!aggregates && recordsMatched > rows);
  let warning: string | undefined;
  if (potentiallyTruncated) warning = 'narrow the window or the filter before drawing conclusions';
  else if (rows === 0) warning = 'no rows: an empty result does not prove a recovery';
  return {
    ...(declaredLimit === undefined ? {} : { declaredLimit }),
    aggregates,
    potentiallyTruncated,
    ...(warning === undefined ? {} : { warning }),
  };
}

/**
 * Parses the window of a query, refusing an invalid or empty interval.
 *
 * @param start - ISO start
 * @param end - ISO end
 * @returns The two dates
 */
export function queryWindow(
  start: string | undefined,
  end: string | undefined,
): { readonly start: Date; readonly end: Date } {
  const from = new Date(start ?? '');
  const to = new Date(end ?? '');
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || from >= to) {
    throw new Error('Give --start and --end as ISO times, start before end');
  }
  return { start: from, end: to };
}
