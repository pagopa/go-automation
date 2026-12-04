import type { WatchtowerKnownError } from './WatchtowerKnownError.js';

/**
 * What the report reads of Watchtower: the known errors, and the names of the alarms and of the runbooks of each
 * product, by the product's upper-case slug.
 */
export interface WatchtowerSnapshot {
  readonly knownErrors: ReadonlyArray<WatchtowerKnownError>;
  readonly alarmNames: ReadonlyMap<string, ReadonlySet<string>>;
  readonly runbookNames: ReadonlyMap<string, ReadonlySet<string>>;
}
