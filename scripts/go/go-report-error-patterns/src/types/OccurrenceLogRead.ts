import type { AWSCloudWatchLogsQueryStatistics } from '@pagopa/go-aws/cloudwatch-logs/insights';
import type { OccurrenceLogRows } from './OccurrenceLogRows.js';

/** Rows read for one occurrence, with the response size and the scan statistics. */
export interface OccurrenceLogRead extends OccurrenceLogRows {
  readonly rowsReceived: number;
  readonly truncated: boolean;
  readonly statistics: AWSCloudWatchLogsQueryStatistics;
}
