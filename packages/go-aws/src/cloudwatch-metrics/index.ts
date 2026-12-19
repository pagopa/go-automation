/**
 * @pagopa/go-aws/cloudwatch-metrics — requires the peer `@aws-sdk/client-cloudwatch`.
 */

export { CLOUDWATCH_CLIENT } from './CLOUDWATCH_CLIENT.js';
export { AWSCloudWatchMetricsService } from './AWSCloudWatchMetricsService.js';
export type { MetricDatapoint } from './models/MetricDatapoint.js';
export type { MetricDescriptor } from './models/MetricDescriptor.js';
export type { MetricDimension } from './models/MetricDimension.js';
export type { MetricFilter } from './models/MetricFilter.js';
export type { MetricQuery } from './models/MetricQuery.js';
export type { MetricSeries } from './models/MetricSeries.js';
export type { MetricSeriesStatus } from './models/MetricSeriesStatus.js';
export type { MetricTimeRange } from './models/MetricTimeRange.js';
export type { CloudWatchClient } from '@aws-sdk/client-cloudwatch';
