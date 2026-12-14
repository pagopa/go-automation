/** The resources a runbook names. */
export interface DossierResources {
  readonly logGroups: ReadonlyArray<string>;
  readonly lambdas: ReadonlyArray<string>;
  readonly apis: ReadonlyArray<string>;
  readonly services: ReadonlyArray<string>;
  readonly downstreams: ReadonlyArray<string>;
}
