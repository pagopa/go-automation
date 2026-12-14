import type { AWSCloudWatchLogsQueryResult, GOLogsInsightsResultField } from '@pagopa/go-aws/cloudwatch-logs/insights';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AlarmOccurrence } from '../../types/AlarmOccurrence.js';
import { OccurrenceLogCache } from '../log-cache.js';

/** Returns a synthetic alarm occurrence with a fixed-width window. */
export function alarmOccurrence(timestamp = '2026-11-25T13:14:15.000Z'): AlarmOccurrence {
  const instant = new Date(timestamp);
  return {
    timestamp: instant,
    queryWindows: [{ start: new Date(instant.getTime() - 60_000), end: new Date(instant.getTime() + 60_000) }],
    evaluatingDatapointTimestamps: [],
  };
}

/** Wraps fixture rows in a completed Logs Insights query response. */
export function logsResult(
  rows: ReadonlyArray<ReadonlyArray<GOLogsInsightsResultField>>,
  recordsMatched: number = rows.length,
  bytesScanned = 1024,
): AWSCloudWatchLogsQueryResult {
  const statistics = { recordsMatched, recordsScanned: recordsMatched, bytesScanned };
  return {
    rows,
    statistics,
    queryExecutions: [{ queryId: 'test-query', profile: 'test-profile', logGroups: ['/logs/test'], statistics }],
  };
}

type TemporaryCacheTestFn<T> = (directory: string) => Promise<T>;

/** Runs a test with a private temporary cache directory, removed at the end. */
export async function withTemporaryCache<T>(run: TemporaryCacheTestFn<T>): Promise<T> {
  const directory = await mkdtemp(join(tmpdir(), 'go-report-error-patterns-'));
  try {
    return await run(directory);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

/** Builds a row cache stored in a test directory. */
export function cacheIn(
  directory: string,
  refresh = false,
  profile = 'test-profile',
  region = 'eu-south-1',
): OccurrenceLogCache {
  return new OccurrenceLogCache((fileName) => join(directory, fileName), profile, region, refresh);
}
