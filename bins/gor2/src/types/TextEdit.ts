/** A replacement of the characters between two offsets of a source. */
export interface TextEdit {
  readonly start: number;
  readonly end: number;
  readonly text: string;
}
