import type { AWSCloudWatchLogsTimeRange } from '@pagopa/go-aws/cloudwatch-logs/insights';

/** Alarm transition and the half-open log windows, sorted and disjoint, analyzed for it. */
export interface AlarmOccurrence {
  readonly timestamp: Date;
  readonly historySummary?: string | undefined;
  readonly queryWindows: ReadonlyArray<AWSCloudWatchLogsTimeRange>;
  readonly evaluatingDatapointTimestamps: ReadonlyArray<Date>;
}
