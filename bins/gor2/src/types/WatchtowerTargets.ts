import type { WatchtowerTarget } from './WatchtowerTarget.js';

/**
 * The Watchtower alarms of a runbook's alarm names: found once, missing, or in more than one product; `siblings` are
 * the other alarms Watchtower has with the same name in another environment, or without one.
 */
export interface WatchtowerTargets {
  readonly targets: ReadonlyArray<WatchtowerTarget>;
  readonly missing: ReadonlyArray<string>;
  readonly ambiguous: ReadonlyArray<string>;
  readonly siblings: ReadonlyArray<string>;
}
