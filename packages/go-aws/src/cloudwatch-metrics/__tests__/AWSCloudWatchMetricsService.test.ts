import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { GetMetricDataCommand, ListMetricsCommand, type CloudWatchClient } from '@aws-sdk/client-cloudwatch';

import { FakeAwsClient } from '../../__tests__/helpers/FakeAwsClient.js';
import { AWSCloudWatchMetricsService } from '../AWSCloudWatchMetricsService.js';
import type { MetricQuery } from '../models/MetricQuery.js';

const RANGE = { start: new Date('2026-05-18T09:00:00.000Z'), end: new Date('2026-05-18T12:00:00.000Z') };
const NINE = new Date('2026-05-18T09:00:00.000Z');
const TEN = new Date('2026-05-18T10:00:00.000Z');

/** The hourly sum of a metric of a function. */
function queryOf(functionName: string, accountId?: string): MetricQuery {
  return {
    namespace: 'AWS/Lambda',
    metricName: 'Invocations',
    dimensions: [{ name: 'FunctionName', value: functionName }],
    periodSeconds: 3600,
    stat: 'Sum',
    ...(accountId === undefined ? {} : { accountId }),
  };
}

describe('AWSCloudWatchMetricsService', () => {
  it('maps CloudWatch metric timestamps and values to datapoints', async () => {
    const timestamp = new Date('2026-05-18T10:00:00.000Z');
    const client = new FakeAwsClient([{ MetricDataResults: [{ Timestamps: [timestamp], Values: [42] }] }]);

    const results = await new AWSCloudWatchMetricsService(client.as<CloudWatchClient>()).getMetricData(
      'AWS/ApiGateway',
      '5XXError',
      [{ name: 'ApiName', value: 'pn-api' }],
      { start: new Date('2026-05-18T09:00:00.000Z'), end: new Date('2026-05-18T11:00:00.000Z') },
      60,
      'Sum',
    );

    assert.deepStrictEqual(results, [{ timestamp, value: 42 }]);
    assert.strictEqual(client.sent(GetMetricDataCommand).length, 1);
  });

  it('asks many metrics together, each in its own account', async () => {
    const client = new FakeAwsClient([
      {
        MetricDataResults: [
          { Id: 'm1', StatusCode: 'Complete', Timestamps: [NINE], Values: [2] },
          { Id: 'm0', StatusCode: 'Complete', Timestamps: [NINE], Values: [1] },
        ],
      },
    ]);
    const { signal } = new AbortController();

    const series = await new AWSCloudWatchMetricsService(client.as<CloudWatchClient>()).getMetricSeries(
      [queryOf('first'), queryOf('second', '123456789012')],
      RANGE,
      signal,
    );

    assert.deepStrictEqual(series, [
      { status: 'complete', datapoints: [{ timestamp: NINE, value: 1 }] },
      { status: 'complete', datapoints: [{ timestamp: NINE, value: 2 }] },
    ]);
    assert.deepStrictEqual(client.inputs(GetMetricDataCommand), [
      {
        StartTime: RANGE.start,
        EndTime: RANGE.end,
        ScanBy: 'TimestampAscending',
        MetricDataQueries: [
          {
            Id: 'm0',
            MetricStat: {
              Metric: {
                Namespace: 'AWS/Lambda',
                MetricName: 'Invocations',
                Dimensions: [{ Name: 'FunctionName', Value: 'first' }],
              },
              Period: 3600,
              Stat: 'Sum',
            },
          },
          {
            Id: 'm1',
            AccountId: '123456789012',
            MetricStat: {
              Metric: {
                Namespace: 'AWS/Lambda',
                MetricName: 'Invocations',
                Dimensions: [{ Name: 'FunctionName', Value: 'second' }],
              },
              Period: 3600,
              Stat: 'Sum',
            },
          },
        ],
      },
    ]);
    assert.deepStrictEqual(client.sendOptions, [{ abortSignal: signal }]);
  });

  it('follows the pages, and a metric ends as its last page says', async () => {
    const client = new FakeAwsClient([
      {
        NextToken: 'next',
        MetricDataResults: [
          { Id: 'm0', StatusCode: 'PartialData', Timestamps: [NINE], Values: [1] },
          { Id: 'm1', StatusCode: 'Complete', Timestamps: [NINE], Values: [7] },
        ],
      },
      { MetricDataResults: [{ Id: 'm0', StatusCode: 'Complete', Timestamps: [TEN], Values: [2] }] },
    ]);

    const series = await new AWSCloudWatchMetricsService(client.as<CloudWatchClient>()).getMetricSeries(
      [queryOf('first'), queryOf('second')],
      RANGE,
    );

    assert.deepStrictEqual(series, [
      {
        status: 'complete',
        datapoints: [
          { timestamp: NINE, value: 1 },
          { timestamp: TEN, value: 2 },
        ],
      },
      { status: 'complete', datapoints: [{ timestamp: NINE, value: 7 }] },
    ]);
    assert.deepStrictEqual(
      client.inputs(GetMetricDataCommand).map((input) => input['NextToken']),
      [undefined, 'next'],
    );
  });

  it('tells a metric without data from one that could not be read', async () => {
    const client = new FakeAwsClient([
      {
        MetricDataResults: [
          { Id: 'm0', StatusCode: 'Complete', Timestamps: [], Values: [] },
          { Id: 'm1', StatusCode: 'PartialData', Timestamps: [NINE], Values: [1] },
          { Id: 'm2', StatusCode: 'Forbidden' },
          { Id: 'm3', StatusCode: 'InternalError' },
        ],
      },
    ]);

    const series = await new AWSCloudWatchMetricsService(client.as<CloudWatchClient>()).getMetricSeries(
      ['empty', 'partial', 'forbidden', 'broken', 'unanswered'].map((name) => queryOf(name)),
      RANGE,
    );

    assert.deepStrictEqual(
      series.map(({ status }) => status),
      ['complete', 'partial', 'forbidden', 'failed', 'failed'],
    );
  });

  it('sends at most 500 metrics in a request', async () => {
    const client = new FakeAwsClient((command) => ({
      MetricDataResults: (command as GetMetricDataCommand).input.MetricDataQueries?.map((query) => ({
        Id: query.Id,
        StatusCode: 'Complete',
      })),
    }));

    const series = await new AWSCloudWatchMetricsService(client.as<CloudWatchClient>()).getMetricSeries(
      Array.from({ length: 501 }, (_, index) => queryOf(`function-${String(index)}`)),
      RANGE,
    );

    assert.strictEqual(series.length, 501);
    assert.ok(series.every(({ status }) => status === 'complete'));
    assert.deepStrictEqual(
      client.sent(GetMetricDataCommand).map((command) => command.input.MetricDataQueries?.length),
      [500, 1],
    );
  });

  it('asks nothing for no metrics', async () => {
    const client = new FakeAwsClient();

    const series = await new AWSCloudWatchMetricsService(client.as<CloudWatchClient>()).getMetricSeries([], RANGE);

    assert.deepStrictEqual(series, []);
    assert.deepStrictEqual(client.commands, []);
  });

  it('lists the metrics of a source account, page after page', async () => {
    const client = new FakeAwsClient([
      {
        NextToken: 'next',
        Metrics: [
          {
            Namespace: 'AWS/Lambda',
            MetricName: 'Invocations',
            Dimensions: [{ Name: 'FunctionName', Value: 'first' }, { Name: 'Incomplete' }],
          },
          { Namespace: 'AWS/Lambda' },
        ],
      },
      { Metrics: [{ Namespace: 'AWS/Lambda', MetricName: 'Invocations' }] },
    ]);

    const metrics = await new AWSCloudWatchMetricsService(client.as<CloudWatchClient>()).listMetrics({
      namespace: 'AWS/Lambda',
      metricName: 'Invocations',
      accountId: '123456789012',
    });

    assert.deepStrictEqual(metrics, [
      {
        namespace: 'AWS/Lambda',
        metricName: 'Invocations',
        dimensions: [{ name: 'FunctionName', value: 'first' }],
      },
      { namespace: 'AWS/Lambda', metricName: 'Invocations', dimensions: [] },
    ]);
    const filter = {
      Namespace: 'AWS/Lambda',
      MetricName: 'Invocations',
      IncludeLinkedAccounts: true,
      OwningAccount: '123456789012',
    };
    assert.deepStrictEqual(client.inputs(ListMetricsCommand), [filter, { ...filter, NextToken: 'next' }]);
  });

  it('stops listing when the token of the next page repeats itself', async () => {
    const client = new FakeAwsClient(() => ({ NextToken: 'same' }));
    const { signal } = new AbortController();

    const metrics = await new AWSCloudWatchMetricsService(client.as<CloudWatchClient>()).listMetrics(
      { namespace: 'AWS/Lambda' },
      signal,
    );

    assert.deepStrictEqual(metrics, []);
    assert.deepStrictEqual(client.inputs(ListMetricsCommand), [
      { Namespace: 'AWS/Lambda' },
      { Namespace: 'AWS/Lambda', NextToken: 'same' },
    ]);
    assert.deepStrictEqual(client.sendOptions, [{ abortSignal: signal }, { abortSignal: signal }]);
  });
});
