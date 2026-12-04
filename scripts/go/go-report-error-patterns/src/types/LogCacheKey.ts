/** Read that produced the rows of one occurrence. */
export interface LogCacheKey {
  readonly alarmName: string;
  readonly logGroup: string;
  readonly query: string;
  readonly start: string;
  readonly end: string;
}
