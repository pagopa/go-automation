import type { WatchtowerTarget } from './WatchtowerTarget.js';

/** One environment of one Watchtower alarm of a runbook: what `rta` checks and reports on its own. */
export interface RtaPair {
  readonly target: WatchtowerTarget;
  readonly environmentId: string;
  readonly environmentName: string;
}
