import type {
  AWSCloudWatchLogsQueryResult,
  AWSCloudWatchLogsQueryService,
} from '@pagopa/go-aws/cloudwatch-logs/insights';

/**
 * A CloudWatch Logs reader for the tests: answers each query with one row carrying the query text and counts the calls.
 *
 * @param sources - Source keys it lists
 * @returns The reader and its call counter
 */
export function fakeLogs(sources: ReadonlyArray<string> = []): {
  readonly service: AWSCloudWatchLogsQueryService;
  readonly calls: string[];
} {
  const calls: string[] = [];
  const service: AWSCloudWatchLogsQueryService = {
    forTarget: () => service,
    forExecution: () => service,
    getConfiguredSources: () => sources.map((key) => ({ key, service })),
    query: async (_groups, query) => {
      calls.push(query);
      return Promise.resolve([[{ field: '@message', value: query }]]);
    },
    queryWithStatistics: async (_groups, query): Promise<AWSCloudWatchLogsQueryResult> => {
      calls.push(query);
      if (query.includes('fail')) throw new Error('AccessDeniedException: not authorized');
      return Promise.resolve({
        rows: [[{ field: '@message', value: query }]],
        statistics: { bytesScanned: 1, recordsScanned: 1, recordsMatched: query.includes('saturated') ? 99 : 1 },
        queryExecutions: query.includes('saturated')
          ? [
              {
                queryId: 'q',
                profile: 'p',
                logGroups: ['g'],
                statistics: { bytesScanned: 1, recordsScanned: 1, recordsMatched: 99 },
                unreadPages: 'budget',
              },
            ]
          : [],
      });
    },
  };
  return { service, calls };
}

/** A fixed window. */
export const WINDOW = { start: new Date('2026-01-01T10:00:00Z'), end: new Date('2026-01-01T10:30:00Z') };
