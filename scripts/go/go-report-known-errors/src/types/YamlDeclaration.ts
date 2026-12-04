import type { YamlKnownError } from './YamlKnownError.js';

/**
 * A known error as one YAML runbook declares it, with the product of that runbook: a COMMON code has one declaration
 * in each runbook that lists it.
 */
export interface YamlDeclaration {
  readonly knownError: YamlKnownError;
  readonly runbook: string;
  readonly product: string;
}
