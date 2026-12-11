/**
 * Risultati dello scaricamento delle timeline da pn-Timelines
 */
export interface FetchTimelinesResult {
  readonly totalIuns: number;
  readonly timelinesFetchedCount: number;
  readonly emptyTimelinesCount: number;
  readonly errorsCount: number;
  readonly filteredIuns: ReadonlyArray<string>;
}
