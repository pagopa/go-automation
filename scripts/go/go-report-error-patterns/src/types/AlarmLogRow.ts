/** One event delivered by Logs Insights for local pattern mining. */
export interface AlarmLogRow {
  readonly text: string;
  readonly timestamp: number;
  readonly pointer?: string | undefined;
}
