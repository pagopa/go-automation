/**
 * Absolute time range of a metric read: `start` included, `end` excluded. CloudWatch rounds `start` down, to the minute
 * or more for older data, so a first datapoint may come just before it.
 */
export interface MetricTimeRange {
  readonly start: Date;
  readonly end: Date;
}
