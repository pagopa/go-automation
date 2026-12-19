/**
 * Which metrics to list.
 */
export interface MetricFilter {
  readonly namespace: string;
  readonly metricName?: string;
  /** Source account to list, when the credentials belong to a monitoring account that reads it. */
  readonly accountId?: string;
}
