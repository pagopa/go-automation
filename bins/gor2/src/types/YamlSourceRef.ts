/** A go-runbooks YAML runbook, given as a local path or as a GitHub URL of the expected repository. */
export interface YamlSourceRef {
  readonly kind: 'yaml';
  readonly input: string;
  readonly runbookPath: string;
  readonly requestedRef?: string;
}
