/**
 * How the read of a metric ended:
 *
 * - `complete`: every datapoint of the time range is there, so a missing period had no data;
 * - `partial`: CloudWatch returned only some of the datapoints;
 * - `forbidden`: the credentials cannot read the metric, or its account does not share it;
 * - `failed`: CloudWatch reported an internal error, or did not answer for this metric.
 */
export type MetricSeriesStatus = 'complete' | 'partial' | 'forbidden' | 'failed';
