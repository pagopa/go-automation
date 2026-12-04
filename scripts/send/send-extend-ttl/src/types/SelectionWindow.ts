/** The window a run selects on: how many days ahead, counted from when. */
export interface SelectionWindow {
  readonly days: number;
  readonly now: Date;
}
