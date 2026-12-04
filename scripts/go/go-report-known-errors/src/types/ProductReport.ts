import type { CodeLocation } from './CodeLocation.js';
import type { KnownErrorDifference } from './KnownErrorDifference.js';
import type { KnownErrorFormIssue } from './KnownErrorFormIssue.js';
import type { KnownErrorLinkIssue } from './KnownErrorLinkIssue.js';
import type { KnownErrorTotals } from './KnownErrorTotals.js';

/**
 * The comparison of the known errors of one product across go-runbook, the YAML runbooks and Watchtower.
 */
export interface ProductReport {
  readonly product: string;
  readonly totals: KnownErrorTotals;
  /** The go-runbook codes missing in the YAML of their runbook, among the runbooks that have one. */
  readonly missingInYaml: ReadonlyArray<CodeLocation>;
  readonly missingInWatchtower: ReadonlyArray<CodeLocation>;
  /** The keys of the go-runbook runbooks without a YAML runbook. */
  readonly runbooksWithoutYaml: ReadonlyArray<string>;
  /** The ids of the YAML runbooks without a go-runbook runbook. */
  readonly yamlWithoutRunbook: ReadonlyArray<string>;
  /** The YAML codes go-runbook does not have: the documented-only known errors, and any mistake. */
  readonly extraInYaml: ReadonlyArray<CodeLocation>;
  /** The Watchtower codes in the go-runbook form that go-runbook does not have, likely codes rewritten since. */
  readonly extraInWatchtower: ReadonlyArray<string>;
  /** How many Watchtower known errors have a `V1-` code, the «Da classificare» containers apart. */
  readonly v1Count: number;
  readonly unclassifiedCount: number;
  readonly differences: ReadonlyArray<KnownErrorDifference>;
  readonly linkIssues: ReadonlyArray<KnownErrorLinkIssue>;
  readonly formIssues: ReadonlyArray<KnownErrorFormIssue>;
}
