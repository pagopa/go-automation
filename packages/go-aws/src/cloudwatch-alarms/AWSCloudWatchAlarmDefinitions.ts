import type { CompositeAlarm, LogAlarm, MetricAlarm } from '@aws-sdk/client-cloudwatch';

/**
 * Every alarm of one account and region, by type.
 */
export interface AWSCloudWatchAlarmDefinitions {
  readonly metricAlarms: ReadonlyArray<MetricAlarm>;
  readonly compositeAlarms: ReadonlyArray<CompositeAlarm>;
  readonly logAlarms: ReadonlyArray<LogAlarm>;
}
