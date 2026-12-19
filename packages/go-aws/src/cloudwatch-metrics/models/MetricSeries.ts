import type { MetricDatapoint } from './MetricDatapoint.js';
import type { MetricSeriesStatus } from './MetricSeriesStatus.js';

/**
 * Datapoints of one metric, oldest first, with how its read ended.
 */
export interface MetricSeries {
  readonly status: MetricSeriesStatus;
  readonly datapoints: ReadonlyArray<MetricDatapoint>;
}
