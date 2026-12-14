import type { CodeKnownError } from './CodeKnownError.js';
import type { DossierResources } from './DossierResources.js';

/** The automated runbook found in the catalog, or the fact that there is none. */
export interface CodeModel {
  readonly status: 'registered' | 'absent';
  readonly key?: string;
  readonly product?: string;
  readonly kind?: string;
  readonly alarmNames: ReadonlyArray<string>;
  readonly directory?: string;
  readonly files: ReadonlyArray<string>;
  readonly knownErrors: ReadonlyArray<CodeKnownError>;
  readonly resources: Pick<DossierResources, 'logGroups' | 'lambdas'>;
}
