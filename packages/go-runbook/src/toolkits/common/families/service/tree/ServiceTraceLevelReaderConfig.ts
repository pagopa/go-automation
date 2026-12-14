import type { TimeRangeFromParams } from '../../../time/TimeRangeFromParams.js';
import type { AccountLogGroup } from '../../../accounts/AccountLogGroup.js';

export interface ServiceTraceLevelReaderConfig {
  readonly id: string;
  readonly label: string;
  readonly serviceName: string;
  readonly logGroups: ReadonlyArray<string | AccountLogGroup>;
  readonly queryTemplate: string;
  readonly queryProfileId: string;
  readonly timeRangeFromParams: TimeRangeFromParams;
}
