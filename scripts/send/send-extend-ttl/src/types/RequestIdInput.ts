/** What the input file contained. */
export interface RequestIdInput {
  /** The ids to work on, de-duplicated, in first-seen order. */
  readonly requestIds: ReadonlyArray<string>;

  /** How many lines were dropped as repeats of an earlier one. */
  readonly duplicates: number;
}
