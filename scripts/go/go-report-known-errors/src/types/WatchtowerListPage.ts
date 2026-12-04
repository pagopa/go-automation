/**
 * A page of a list of Watchtower, read by offset: its rows and how many the whole list has.
 */
export interface WatchtowerListPage<Row> {
  readonly items: ReadonlyArray<Row>;
  readonly total: number;
}
