import type { AlarmAnalysisDto, AlarmEventDto } from '@go-automation/go-watchtower-client';

import type { WatchtowerTarget } from './WatchtowerTarget.js';

/** What Watchtower knows of one alarm: occurrences, the first and the latest, and the linked analyses. */
export interface WatchtowerSnapshot {
  readonly target: WatchtowerTarget;
  readonly total: number;
  readonly first?: AlarmEventDto;
  readonly latest: ReadonlyArray<AlarmEventDto>;
  readonly analyses: ReadonlyArray<AlarmAnalysisDto>;
}
