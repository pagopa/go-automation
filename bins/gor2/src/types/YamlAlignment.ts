/** How the known errors of a YAML runbook line up with the catalog of the local go-runbook. */
export interface YamlAlignment {
  readonly paired: boolean;
  readonly missingInYaml: ReadonlyArray<string>;
  readonly shouldBeAutomated: ReadonlyArray<string>;
  readonly automatedNotInCatalog: ReadonlyArray<string>;
}
