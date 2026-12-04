import type { KnownErrorField } from './KnownErrorField.js';
import type { KnownErrorValue } from './KnownErrorValue.js';

/**
 * A field of the same known error that differs between the sources, with the value of each source that has one.
 */
export interface KnownErrorDifference {
  readonly code: string;
  readonly field: KnownErrorField;
  readonly values: ReadonlyArray<KnownErrorValue>;
}
