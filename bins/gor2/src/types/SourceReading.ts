import type { Dossier } from './Dossier.js';

/** What reading a source produced, before the catalog is consulted. */
export interface SourceReading {
  readonly dossier: Dossier;
  readonly fallbackKey?: string;
  readonly notes: ReadonlyArray<string>;
  readonly files: Readonly<Record<string, string | object>>;
  readonly yamlPath?: string;
}
