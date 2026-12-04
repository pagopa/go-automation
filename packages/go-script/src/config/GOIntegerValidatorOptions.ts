/**
 * Integer Validator Options
 */

/** Bounds accepted by `integerValidator`, both inclusive; an absent bound does not limit. */
export interface GOIntegerValidatorOptions {
  readonly min?: number;
  readonly max?: number;
}
