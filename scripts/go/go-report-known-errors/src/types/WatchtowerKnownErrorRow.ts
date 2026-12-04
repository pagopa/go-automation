/**
 * A known error of Watchtower, as its list answers it: what the report reads of it, with how many alarms, runbooks and
 * resolutions it has, so that only the known errors that have some are read further.
 */
export interface WatchtowerKnownErrorRow {
  readonly id: string;
  readonly productId: string;
  readonly code: string;
  readonly name: string;
  readonly cause: string | null;
  readonly archivedAt: string | null;
  readonly alarmCount: number;
  readonly runbookCount: number;
  readonly resolutionCount: number;
}
