import type { AppliedChange } from './AppliedChange.js';
import type { ConfluenceUser } from './ConfluenceUser.js';

/** `patch.json`: the revision prepared by `patch`, bound to its base. */
export interface PreparedPatch {
  readonly pageId: string;
  readonly baseVersion: number;
  readonly baseSha256: string;
  readonly bodySha256: string;
  readonly author: ConfluenceUser;
  readonly revision: string;
  readonly changelog: string;
  readonly changes: ReadonlyArray<AppliedChange>;
}
