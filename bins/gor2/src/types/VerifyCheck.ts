import type { VerifyResourceKind } from './VerifyResourceKind.js';
import type { VerifyStatus } from './VerifyStatus.js';

/** One resource of the source checked on AWS. */
export interface VerifyCheck {
  readonly kind: VerifyResourceKind;
  readonly name: string;
  readonly status: VerifyStatus;
  readonly profile?: string;
  readonly environment?: string;
  readonly account?: string;
  readonly detail?: string;
}
