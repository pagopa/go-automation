import type { ChangelogEntry } from './ChangelogEntry.js';
import type { DossierResources } from './DossierResources.js';
import type { KnownCase } from './KnownCase.js';

/** The runbook as its source documents it, in the same shape for Confluence and YAML. */
export interface Dossier {
  readonly source: {
    readonly kind: 'confluence' | 'yaml';
    readonly ref: string;
    readonly version?: number;
    readonly title: string;
  };
  readonly alarm: {
    readonly name: string;
    readonly environments: ReadonlyArray<string>;
  };
  readonly resources: DossierResources;
  readonly knownCases: ReadonlyArray<KnownCase>;
  readonly changelog: ReadonlyArray<ChangelogEntry>;
}
