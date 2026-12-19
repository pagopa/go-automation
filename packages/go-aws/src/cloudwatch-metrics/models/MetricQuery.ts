import type { MetricDimension } from './MetricDimension.js';

/**
 * One metric to read together with others, in its own account.
 */
export interface MetricQuery {
  readonly namespace: string;
  readonly metricName: string;
  readonly dimensions: ReadonlyArray<MetricDimension>;
  readonly periodSeconds: number;
  readonly stat: string;
  /** Source account of the metric, when the credentials belong to a monitoring account that reads it. */
  readonly accountId?: string;
}
