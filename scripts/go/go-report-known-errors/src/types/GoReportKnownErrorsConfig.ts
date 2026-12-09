/**
 * The validated configuration of go-report-known-errors.
 */
export interface GoReportKnownErrorsConfig {
  /** The folder of the YAML runbooks of go-runbooks, read recursively. */
  readonly runbooksDir: string;

  /** The address of Watchtower, as `https://watchtower.example.com`. */
  readonly watchtowerUrl: string;
}
