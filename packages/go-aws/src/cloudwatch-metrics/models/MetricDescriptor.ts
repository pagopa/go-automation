import type { MetricDimension } from './MetricDimension.js';

/**
 * A metric that exists in CloudWatch.
 */
export interface MetricDescriptor {
  readonly namespace: string;
  readonly metricName: string;
  readonly dimensions: ReadonlyArray<MetricDimension>;
}
