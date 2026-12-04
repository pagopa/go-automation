import type { WatchtowerResolution } from './WatchtowerResolution.js';

/**
 * A known error of Watchtower, with the names of its alarms and runbooks and its resolutions.
 */
export interface WatchtowerKnownError {
  /** The slug of its product, upper case, as go-runbook names the product (`SEND`). */
  readonly product: string;
  readonly code: string;
  readonly name: string;
  readonly cause: string | null;
  readonly archived: boolean;
  readonly alarmNames: ReadonlyArray<string>;
  readonly runbookNames: ReadonlyArray<string>;
  readonly resolutions: ReadonlyArray<WatchtowerResolution>;
}
