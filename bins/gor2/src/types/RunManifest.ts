import type { SourceRef } from './SourceRef.js';

/** `run.json`: what a run is about. */
export interface RunManifest {
  readonly runId: string;
  readonly createdAt: string;
  readonly key: string;
  readonly source: SourceRef;
  readonly yamlPath?: string;
}
