/** One ALB access-log entry in error, without query strings, IPs, user agent or redirect URL. */
export interface AlbErrorRow {
  readonly timestamp: string;
  readonly elbStatus: string;
  readonly targetStatus: string;
  readonly targetProcessingTime: string;
  readonly method: string;
  readonly path: string;
  readonly traceId: string;
  readonly actions: string;
  readonly errorReason: string;
}
