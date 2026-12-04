/**
 * A known error of Watchtower whose links differ from its go-runbook runbooks: the alarms of those runbooks that the
 * product has and the known error is not linked to, the runbooks of the product with the same name as those runbooks
 * that it is not linked to, and the alarms it is linked to that none of those runbooks has.
 */
export interface KnownErrorLinkIssue {
  readonly code: string;
  readonly missingAlarms: ReadonlyArray<string>;
  readonly missingRunbooks: ReadonlyArray<string>;
  readonly extraAlarms: ReadonlyArray<string>;
}
