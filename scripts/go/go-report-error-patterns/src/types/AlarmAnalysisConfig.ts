import type { AWSCloudWatchLogsTimeRange } from '@pagopa/go-aws/cloudwatch-logs/insights';
import type { AlarmQuery } from './AlarmQuery.js';
import type { PatternEngine } from './PatternEngine.js';

/** An alarm entry validated before credentials and CloudWatch requests. */
export interface AlarmAnalysisConfig {
  readonly alarmName: string;
  readonly alarmQuery: AlarmQuery;
  readonly timeRange: AWSCloudWatchLogsTimeRange;
  readonly profiles: ReadonlyArray<string>;
  readonly timeWindowExtraSeconds: number;
  readonly patternEngine: PatternEngine;
  readonly resolveStaticTokens: boolean;
}
