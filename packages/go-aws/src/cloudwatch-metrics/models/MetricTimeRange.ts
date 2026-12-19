/**
 * Absolute time range of a metric read: `start` included, `end` excluded.
 */
export interface MetricTimeRange {
  readonly start: Date;
  readonly end: Date;
}
