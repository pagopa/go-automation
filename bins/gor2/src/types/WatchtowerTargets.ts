import type { WatchtowerTarget } from './WatchtowerTarget.js';

/** The Watchtower alarms of a runbook's alarm names: found once, missing, or in more than one product. */
export interface WatchtowerTargets {
  readonly targets: ReadonlyArray<WatchtowerTarget>;
  readonly missing: ReadonlyArray<string>;
  readonly ambiguous: ReadonlyArray<string>;
}
