import type { AWSActiveOperationRegistry } from '@pagopa/go-aws';
import type {
  AWSCloudWatchLogsQueryOptions,
  AWSCloudWatchLogsQueryResult,
  AWSCloudWatchLogsQueryService,
  AWSCloudWatchLogsTarget,
  AWSCloudWatchLogsTimeRange,
  GOLogsInsightsResultField,
} from '@pagopa/go-aws/cloudwatch-logs/insights';

import type { QuerySink } from '../types/QuerySink.js';
import { describeQuery, sourceScope, targetScope } from './queryIdentity.js';
import { toRecordedError, toRecordedResult } from './recordedErrors.js';

/**
 * A CloudWatch Logs reader that answers as the reader it wraps and writes every read, answer or error, into the sink.
 * The readers it derives (other target, execution, configured sources) record too, under their own scope.
 */
export class RecordingLogsService implements AWSCloudWatchLogsQueryService {
  constructor(
    private readonly inner: AWSCloudWatchLogsQueryService,
    private readonly scope: string,
    private readonly sink: QuerySink,
  ) {}

  forTarget(
    target: AWSCloudWatchLogsTarget,
    activeOperations?: AWSActiveOperationRegistry,
  ): AWSCloudWatchLogsQueryService {
    return new RecordingLogsService(
      this.inner.forTarget(target, activeOperations),
      targetScope(this.scope, target),
      this.sink,
    );
  }

  forExecution(activeOperations: AWSActiveOperationRegistry): AWSCloudWatchLogsQueryService {
    return new RecordingLogsService(this.inner.forExecution(activeOperations), this.scope, this.sink);
  }

  getConfiguredSources(): ReadonlyArray<{ readonly key: string; readonly service: AWSCloudWatchLogsQueryService }> {
    const sources = this.inner.getConfiguredSources();
    this.sink.recordSources(
      this.scope,
      sources.map((source) => source.key),
    );
    return sources.map((source) => ({
      key: source.key,
      service: new RecordingLogsService(source.service, sourceScope(this.scope, source.key), this.sink),
    }));
  }

  async query(
    logGroups: ReadonlyArray<string>,
    query: string,
    timeRange: AWSCloudWatchLogsTimeRange,
    options?: AWSCloudWatchLogsQueryOptions,
  ): Promise<ReadonlyArray<ReadonlyArray<GOLogsInsightsResultField>>> {
    const described = describeQuery(this.scope, 'query', logGroups, query, timeRange, options);
    try {
      const rows = await this.inner.query(logGroups, query, timeRange, options);
      this.sink.record({ ...described, result: rows });
      return rows;
    } catch (error: unknown) {
      this.sink.record({ ...described, error: toRecordedError(error) });
      throw error;
    }
  }

  async queryWithStatistics(
    logGroups: ReadonlyArray<string>,
    query: string,
    timeRange: AWSCloudWatchLogsTimeRange,
    options?: AWSCloudWatchLogsQueryOptions,
  ): Promise<AWSCloudWatchLogsQueryResult> {
    const described = describeQuery(this.scope, 'queryWithStatistics', logGroups, query, timeRange, options);
    try {
      const result = await this.inner.queryWithStatistics(logGroups, query, timeRange, options);
      this.sink.record({ ...described, result: toRecordedResult(result) });
      return result;
    } catch (error: unknown) {
      this.sink.record({ ...described, error: toRecordedError(error) });
      throw error;
    }
  }
}
