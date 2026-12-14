/** Logs Insights commands and the field used to extract patterns. */
export interface PatternQuery {
  readonly lines: ReadonlyArray<string>;
  readonly patternField: string;
}
