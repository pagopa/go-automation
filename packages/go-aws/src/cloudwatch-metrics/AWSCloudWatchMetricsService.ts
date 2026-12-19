import { GetMetricDataCommand, ListMetricsCommand } from '@aws-sdk/client-cloudwatch';
import type {
  CloudWatchClient,
  GetMetricDataCommandOutput,
  ListMetricsCommandOutput,
  Metric,
  MetricDataQuery,
  MetricDataResult,
  StatusCode,
} from '@aws-sdk/client-cloudwatch';

import type { MetricDatapoint } from './models/MetricDatapoint.js';
import type { MetricDescriptor } from './models/MetricDescriptor.js';
import type { MetricDimension } from './models/MetricDimension.js';
import type { MetricFilter } from './models/MetricFilter.js';
import type { MetricQuery } from './models/MetricQuery.js';
import type { MetricSeries } from './models/MetricSeries.js';
import type { MetricSeriesStatus } from './models/MetricSeriesStatus.js';
import type { MetricTimeRange } from './models/MetricTimeRange.js';

/** Most metrics that one `GetMetricData` request accepts. */
const MAX_QUERIES_PER_REQUEST = 500;

const SERIES_STATUSES: Readonly<Record<StatusCode, MetricSeriesStatus>> = {
  Complete: 'complete',
  PartialData: 'partial',
  Forbidden: 'forbidden',
  InternalError: 'failed',
};

/**
 * Service for querying CloudWatch Metrics.
 *
 * @example
 * ```typescript
 * const service = new AWSCloudWatchMetricsService(script.aws.clients.cloudWatch);
 * const datapoints = await service.getMetricData(
 *   'AWS/ApiGateway',
 *   '5XXError',
 *   [{ name: 'ApiName', value: 'my-api' }],
 *   { start: new Date('2026-01-01'), end: new Date('2026-01-02') },
 * );
 * ```
 */
export class AWSCloudWatchMetricsService {
  constructor(private readonly client: CloudWatchClient) {}

  /**
   * Retrieves metric datapoints from CloudWatch.
   *
   * @param namespace - CloudWatch namespace, e.g. `AWS/ApiGateway`
   * @param metricName - Metric name, e.g. `5XXError`
   * @param dimensions - Metric dimensions
   * @param timeRange - Time range for the query
   * @param periodSeconds - Aggregation period in seconds
   * @param stat - Statistic to retrieve
   * @param signal - Optional abort signal to cancel the request
   * @returns Metric datapoints
   */
  async getMetricData(
    namespace: string,
    metricName: string,
    dimensions: ReadonlyArray<MetricDimension>,
    timeRange: { readonly start: Date; readonly end: Date },
    periodSeconds: number = 300,
    stat: string = 'Sum',
    signal?: AbortSignal,
  ): Promise<ReadonlyArray<MetricDatapoint>> {
    const response = await this.client.send(
      new GetMetricDataCommand({
        StartTime: timeRange.start,
        EndTime: timeRange.end,
        MetricDataQueries: [
          {
            Id: 'query',
            MetricStat: {
              Metric: {
                Namespace: namespace,
                MetricName: metricName,
                Dimensions: dimensions.map((dimension) => ({
                  Name: dimension.name,
                  Value: dimension.value,
                })),
              },
              Period: periodSeconds,
              Stat: stat,
            },
          },
        ],
      }),
      ...(signal !== undefined ? [{ abortSignal: signal }] : []),
    );

    const result = response.MetricDataResults?.[0];
    return result === undefined ? [] : datapointsOf(result);
  }

  /**
   * Reads many metrics together, each in its own account, following every page.
   * Complexity: O(Q + D) where Q is the number of queries and D the number of datapoints.
   *
   * @param queries - Metrics to read; they are sent in requests of at most 500
   * @param timeRange - Time range, the same for every metric
   * @param signal - Optional abort signal to cancel the requests
   * @returns One series per query, in the same order, each with how its read ended
   * @throws The error of the AWS client when a whole request is refused
   *
   * @example
   * ```typescript
   * const [requests] = await service.getMetricSeries(
   *   [
   *     {
   *       namespace: 'AWS/Lambda',
   *       metricName: 'Invocations',
   *       dimensions: [{ name: 'FunctionName', value: 'my-function' }],
   *       periodSeconds: 3600,
   *       stat: 'Sum',
   *       accountId: '123456789012',
   *     },
   *   ],
   *   { start: new Date('2026-01-01'), end: new Date('2026-01-02') },
   * );
   * console.log(requests?.status, requests?.datapoints.length);
   * ```
   */
  async getMetricSeries(
    queries: ReadonlyArray<MetricQuery>,
    timeRange: MetricTimeRange,
    signal?: AbortSignal,
  ): Promise<ReadonlyArray<MetricSeries>> {
    const series: MetricSeries[] = [];
    for (let start = 0; start < queries.length; start += MAX_QUERIES_PER_REQUEST) {
      const batch = queries.slice(start, start + MAX_QUERIES_PER_REQUEST);
      series.push(...(await this.readBatch(batch, timeRange, signal)));
    }
    return series;
  }

  /**
   * Lists the metrics that published data in the last two weeks, following every page.
   * Complexity: O(N) where N is the number of metrics
   *
   * @param filter - Namespace to list, with an optional metric name and source account
   * @param signal - Optional abort signal to cancel the requests
   * @returns The metrics found, with their dimensions
   * @throws The error of the AWS client when a request is refused
   *
   * @example
   * ```typescript
   * const metrics = await service.listMetrics({ namespace: 'AWS/Lambda', metricName: 'Invocations' });
   * console.log(metrics.map((metric) => metric.dimensions));
   * ```
   */
  async listMetrics(filter: MetricFilter, signal?: AbortSignal): Promise<ReadonlyArray<MetricDescriptor>> {
    const metrics: MetricDescriptor[] = [];
    let nextToken: string | undefined;

    do {
      const response: ListMetricsCommandOutput = await this.client.send(
        new ListMetricsCommand({
          Namespace: filter.namespace,
          ...(filter.metricName === undefined ? {} : { MetricName: filter.metricName }),
          ...(filter.accountId === undefined ? {} : { IncludeLinkedAccounts: true, OwningAccount: filter.accountId }),
          ...(nextToken === undefined ? {} : { NextToken: nextToken }),
        }),
        signal === undefined ? {} : { abortSignal: signal },
      );
      metrics.push(...(response.Metrics ?? []).flatMap(metricDescriptorsOf));
      nextToken = followingToken(response.NextToken, nextToken);
    } while (nextToken !== undefined);

    return metrics;
  }

  /** Reads at most {@link MAX_QUERIES_PER_REQUEST} metrics: a metric ends as its last page says. */
  private async readBatch(
    queries: ReadonlyArray<MetricQuery>,
    timeRange: MetricTimeRange,
    signal?: AbortSignal,
  ): Promise<ReadonlyArray<MetricSeries>> {
    const dataQueries = queries.map((query, index) => ({ ...metricDataQueryOf(query), Id: metricIdOf(index) }));
    const datapoints = new Map<string, MetricDatapoint[]>();
    const statuses = new Map<string, MetricSeriesStatus>();
    let nextToken: string | undefined;

    do {
      const response: GetMetricDataCommandOutput = await this.client.send(
        new GetMetricDataCommand({
          StartTime: timeRange.start,
          EndTime: timeRange.end,
          ScanBy: 'TimestampAscending',
          MetricDataQueries: dataQueries,
          ...(nextToken === undefined ? {} : { NextToken: nextToken }),
        }),
        signal === undefined ? {} : { abortSignal: signal },
      );
      for (const result of response.MetricDataResults ?? []) {
        const id = result.Id ?? '';
        const read = datapoints.get(id) ?? [];
        read.push(...datapointsOf(result));
        datapoints.set(id, read);
        statuses.set(id, SERIES_STATUSES[result.StatusCode ?? 'InternalError']);
      }
      nextToken = followingToken(response.NextToken, nextToken);
    } while (nextToken !== undefined);

    return queries.map((_, index) => ({
      status: statuses.get(metricIdOf(index)) ?? 'failed',
      datapoints: datapoints.get(metricIdOf(index)) ?? [],
    }));
  }
}

/** The id that ties a result to its query: CloudWatch wants it to begin with a letter. */
function metricIdOf(index: number): string {
  return `m${String(index)}`;
}

/** The query of CloudWatch for a metric, without its id. */
function metricDataQueryOf(query: MetricQuery): Omit<MetricDataQuery, 'Id'> {
  return {
    ...(query.accountId === undefined ? {} : { AccountId: query.accountId }),
    MetricStat: {
      Metric: {
        Namespace: query.namespace,
        MetricName: query.metricName,
        Dimensions: query.dimensions.map(({ name, value }) => ({ Name: name, Value: value })),
      },
      Period: query.periodSeconds,
      Stat: query.stat,
    },
  };
}

/** The metric that CloudWatch lists, or nothing when it has no name. */
function metricDescriptorsOf(metric: Metric): ReadonlyArray<MetricDescriptor> {
  const { Namespace: namespace, MetricName: metricName, Dimensions: dimensions = [] } = metric;
  if (namespace === undefined || metricName === undefined) return [];
  return [
    {
      namespace,
      metricName,
      dimensions: dimensions.flatMap(({ Name: name, Value: value }) =>
        name === undefined || value === undefined ? [] : [{ name, value }],
      ),
    },
  ];
}

/** Pairs the timestamps and the values of a result. */
function datapointsOf(result: MetricDataResult): ReadonlyArray<MetricDatapoint> {
  const values = result.Values ?? [];
  return (result.Timestamps ?? []).flatMap((timestamp, index) => {
    const value = values[index];
    return value === undefined ? [] : [{ timestamp, value }];
  });
}

/** The token of the next page, or `undefined` at the last one; a token that repeats itself would never end. */
function followingToken(returned: string | undefined, current: string | undefined): string | undefined {
  return returned === '' || returned === current ? undefined : returned;
}
