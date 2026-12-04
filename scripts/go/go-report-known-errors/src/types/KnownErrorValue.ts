import type { KnownErrorSource } from './KnownErrorSource.js';

/**
 * The value of a field of a known error in a source, with the YAML runbook that declares it; an empty text is a field
 * the Watchtower known error does not fill.
 */
export interface KnownErrorValue {
  readonly source: KnownErrorSource;
  readonly runbook: string | undefined;
  readonly text: string;
}
