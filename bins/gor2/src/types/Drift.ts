import type { CasesToPair } from './CasesToPair.js';

/** Where source and code disagree. */
export interface Drift {
  readonly casesOnlyInSource: ReadonlyArray<string>;
  readonly casesOnlyInCode: ReadonlyArray<string>;
  readonly automationMismatch: ReadonlyArray<string>;
  readonly logGroupsOnlyInSource: ReadonlyArray<string>;
  readonly logGroupsOnlyInCode: ReadonlyArray<string>;
  readonly lambdasOnlyInSource: ReadonlyArray<string>;
  readonly lambdasOnlyInCode: ReadonlyArray<string>;
  readonly casesToPair?: CasesToPair;
}
