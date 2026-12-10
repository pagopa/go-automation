import type { ScaffoldField } from './ScaffoldField.js';

/** What `scaffold` rewrites for a family when it copies a runbook of it. */
export interface FamilyRule {
  readonly product: 'SEND' | 'INTEROP';
  readonly family: string;
  readonly fieldFile: string;
  readonly fields: ReadonlyArray<ScaffoldField>;
  readonly removeUnlessGiven: ReadonlyArray<string>;
  readonly alwaysRemove: ReadonlyArray<string>;
  readonly resets: ReadonlyArray<{ readonly file: string; readonly constant: string }>;
}
