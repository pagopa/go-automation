import type { AWSActiveOperationRegistry } from '@pagopa/go-aws';
import type {
  AWSCloudWatchLogsQueryOptions,
  AWSCloudWatchLogsQueryResult,
  AWSCloudWatchLogsQueryService,
  AWSCloudWatchLogsTarget,
  AWSCloudWatchLogsTimeRange,
  GOLogsInsightsResultField,
} from '@pagopa/go-aws/cloudwatch-logs/insights';

import type { RecordedQuery } from '../types/RecordedQuery.js';
import { describeQuery, sourceScope, targetScope } from './queryIdentity.js';
import { fromRecordedError, fromRecordedResult } from './recordedErrors.js';
import type { ReplayBook } from './ReplayBook.js';

/**
 * A CloudWatch Logs reader that never calls AWS: it answers each read with the recording of the same identity, saturated
 * answers included, so the engine makes the same follow-up reads. A read with no recording fails.
 */
export class ReplayLogsService implements AWSCloudWatchLogsQueryService {
  constructor(
    private readonly book: ReplayBook,
    private readonly scope: string,
  ) {}

  forTarget(
    target: AWSCloudWatchLogsTarget,
    _activeOperations?: AWSActiveOperationRegistry,
  ): AWSCloudWatchLogsQueryService {
    return new ReplayLogsService(this.book, targetScope(this.scope, target));
  }

  forExecution(_activeOperations: AWSActiveOperationRegistry): AWSCloudWatchLogsQueryService {
    return this;
  }

  getConfiguredSources(): ReadonlyArray<{ readonly key: string; readonly service: AWSCloudWatchLogsQueryService }> {
    return this.book
      .sourcesOf(this.scope)
      .map((key) => ({ key, service: new ReplayLogsService(this.book, sourceScope(this.scope, key)) }));
  }

  async query(
    logGroups: ReadonlyArray<string>,
    query: string,
    timeRange: AWSCloudWatchLogsTimeRange,
    options?: AWSCloudWatchLogsQueryOptions,
  ): Promise<ReadonlyArray<ReadonlyArray<GOLogsInsightsResultField>>> {
    return (await this.answer(
      describeQuery(this.scope, 'query', logGroups, query, timeRange, options),
    )) as ReadonlyArray<ReadonlyArray<GOLogsInsightsResultField>>;
  }

  async queryWithStatistics(
    logGroups: ReadonlyArray<string>,
    query: string,
    timeRange: AWSCloudWatchLogsTimeRange,
    options?: AWSCloudWatchLogsQueryOptions,
  ): Promise<AWSCloudWatchLogsQueryResult> {
    return fromRecordedResult(
      await this.answer(describeQuery(this.scope, 'queryWithStatistics', logGroups, query, timeRange, options)),
    );
  }

  private async answer(described: Omit<RecordedQuery, 'occurrenceId' | 'result' | 'error'>): Promise<unknown> {
    await Promise.resolve();
    const label = `${described.scope} ${described.logGroups.join(',')} ${described.query.slice(0, 80)}`;
    const recorded = this.book.take(described.identity, label);
    if (recorded === undefined) throw new Error(`No recorded answer for this read: ${label}`);
    if (recorded.error !== undefined) throw fromRecordedError(recorded.error);
    return recorded.result;
  }
}
