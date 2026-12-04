/**
 * A known error as a YAML runbook of go-runbooks declares it, in `common/known-errors` or `common/alarm-analysis`.
 */
export interface YamlKnownError {
  readonly code: string;
  readonly title: string | undefined;
  readonly description: string | undefined;
  readonly resolution: string | undefined;
}
