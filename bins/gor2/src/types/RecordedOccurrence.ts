import type { AlarmAnalysisDto, AlarmEventDto } from '@go-automation/go-watchtower-client';
import type { RtaCheckRow } from '@go-automation/go-watchtower-runbook';

/** One occurrence `rta` checked: the alarm alias it fired as, the event, the check and the linked analysis. */
export interface RecordedOccurrence {
  readonly alarmName: string;
  readonly event: AlarmEventDto;
  readonly row: RtaCheckRow;
  readonly analysis?: AlarmAnalysisDto;
}
