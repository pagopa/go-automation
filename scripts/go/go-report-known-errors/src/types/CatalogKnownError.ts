import type { KnownErrorDescriptor, RunbookDescriptor } from '@pagopa/go-runbook/toolkits/common';

/**
 * A known error of go-runbook with the runbooks that have it: more than one for a COMMON code.
 */
export interface CatalogKnownError {
  readonly knownError: KnownErrorDescriptor;
  readonly runbooks: RunbookDescriptor[];
}
