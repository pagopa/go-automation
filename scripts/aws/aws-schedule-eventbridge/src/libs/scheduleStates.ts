import type { ScheduleState } from '@pagopa/go-aws/scheduler';

/** Schedule states accepted by the `--state` filter */
export const SCHEDULE_STATES: ReadonlyArray<ScheduleState> = ['ENABLED', 'DISABLED'];
