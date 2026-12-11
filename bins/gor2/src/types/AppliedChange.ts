/** One operation of a plan, as it changed the page text. */
export interface AppliedChange {
  readonly op: string;
  readonly target: string;
  readonly before: string;
  readonly after: string;
}
