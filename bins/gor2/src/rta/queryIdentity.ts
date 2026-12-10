import { createHash } from 'node:crypto';

import type {
  AWSCloudWatchLogsQueryOptions,
  AWSCloudWatchLogsTarget,
  AWSCloudWatchLogsTimeRange,
} from '@pagopa/go-aws/cloudwatch-logs/insights';

import type { RecordedQuery } from '../types/RecordedQuery.js';
import type { RecordedQueryMethod } from '../types/RecordedQueryMethod.js';

/** The reader of the occurrence, as the runtime binds it. */
export const OCCURRENCE_SCOPE = 'occurrence';

const RESULT_OPTIONS = [
  'logGroupResolutionMode',
  'partialResults',
  'paginateResults',
  'queryResultsPageSize',
  'maxResultPages',
] as const;

/**
 * Describes one read with what decides its answer: reader scope, method, log groups, exact window, query text and the
 * options that change the result (signal, polling and cleanup handlers are left out).
 *
 * @param scope - The reader that ran it
 * @param method - `query` or `queryWithStatistics`
 * @param logGroups - Log groups, in the order given
 * @param query - Query text
 * @param timeRange - Exact window
 * @param options - Query options
 * @returns The recorded fields and their identity
 */
export function describeQuery(
  scope: string,
  method: RecordedQueryMethod,
  logGroups: ReadonlyArray<string>,
  query: string,
  timeRange: AWSCloudWatchLogsTimeRange,
  options: AWSCloudWatchLogsQueryOptions | undefined,
): Omit<RecordedQuery, 'occurrenceId' | 'result' | 'error'> {
  const picked = Object.fromEntries(
    RESULT_OPTIONS.flatMap((name) => (options?.[name] === undefined ? [] : [[name, options[name]]])),
  );
  const fields = {
    method,
    scope,
    logGroups: [...logGroups],
    query,
    start: timeRange.start.toISOString(),
    end: timeRange.end.toISOString(),
    options: picked,
  };
  return { ...fields, identity: createHash('sha256').update(JSON.stringify(fields)).digest('hex') };
}

/**
 * The scope of a reader bound to another target, from the scope it was bound from.
 *
 * @param scope - The parent scope
 * @param target - The target
 * @returns The child scope
 */
export function targetScope(scope: string, target: AWSCloudWatchLogsTarget): string {
  return `${scope}>target:${target.accountId ?? '-'}@${target.region}`;
}

/**
 * The scope of a configured source of a reader.
 *
 * @param scope - The parent scope
 * @param key - The source key
 * @returns The child scope
 */
export function sourceScope(scope: string, key: string): string {
  return `${scope}>source:${key}`;
}
