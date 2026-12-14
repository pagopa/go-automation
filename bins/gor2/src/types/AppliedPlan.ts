import type { AppliedChange } from './AppliedChange.js';
import type { ChangelogOutcome } from './ChangelogOutcome.js';

/** A plan applied to a page: the body to publish, the original with the declared removals, and what changed. */
export interface AppliedPlan {
  readonly body: string;
  readonly baseline: string;
  readonly changes: ReadonlyArray<AppliedChange>;
  readonly changelog: ChangelogOutcome;
}
