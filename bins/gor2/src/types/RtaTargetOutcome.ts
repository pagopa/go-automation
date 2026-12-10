/** How `rta` went for one alarm of the runbook in one environment. */
export interface RtaTargetOutcome {
  readonly alarm: string;
  readonly status: 'MISSING' | 'AMBIGUOUS' | 'NO_OCCURRENCES' | 'CHECKED';
  readonly env?: string;
  readonly product?: string;
  readonly events?: number;
  readonly checked?: number;
  readonly counts?: Readonly<Record<string, number>>;
  readonly incompleteEvidence?: number;
  readonly analysesUnavailable?: number;
  readonly complete?: boolean;
  readonly errors?: ReadonlyArray<string>;
  readonly misses?: ReadonlyArray<Readonly<Record<string, unknown>>>;
}
