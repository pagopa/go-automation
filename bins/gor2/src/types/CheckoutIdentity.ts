import type { CheckoutRef } from './CheckoutRef.js';

/** What the metadata of a local go-runbooks checkout says about it, read as files. */
export interface CheckoutIdentity {
  readonly dir: string;
  readonly repoSlug?: string;
  readonly ref: CheckoutRef;
}
