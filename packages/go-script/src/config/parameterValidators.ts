/**
 * Validators shared by the parameter declarations of the scripts.
 *
 * Every message names the flag and the value it refused, so the operator
 * reads what to change without opening the help.
 */

import type { GOConfigParameterValidator, GOConfigParameterValue } from './GOConfigParameter.js';
import type { GOIntegerValidatorOptions } from './GOIntegerValidatorOptions.js';

/** What the accepted range reads as, for the error message. */
function describeRange(min: number | undefined, max: number | undefined): string {
  if (min !== undefined && max !== undefined) return `an integer between ${String(min)} and ${String(max)}`;
  if (min === 1) return 'a positive integer';
  if (min === 0) return 'a non-negative integer';
  if (min !== undefined) return `an integer of at least ${String(min)}`;
  if (max !== undefined) return `an integer of at most ${String(max)}`;
  return 'an integer';
}

/**
 * Builds a parameter validator that accepts only integers, optionally within inclusive bounds.
 *
 * @param flagName - Flag name shown in the error message (e.g. `'--limit'`)
 * @param options - Inclusive `min` and `max`; an absent bound does not limit
 * @returns A validator usable in `GOConfigParameterOptions.validator`
 *
 * @example
 * ```typescript
 * { name: 'limit', type: GOConfigParameterType.INT, validator: integerValidator('--limit', { min: 1 }) }
 * { name: 'batch.size', type: GOConfigParameterType.INT, validator: integerValidator('--batch-size', { min: 1, max: 10 }) }
 * ```
 */
export function integerValidator(
  flagName: string,
  options: GOIntegerValidatorOptions = {},
): GOConfigParameterValidator {
  const { min, max } = options;
  const expected = describeRange(min, max);

  return (value: GOConfigParameterValue): boolean | string =>
    typeof value === 'number' &&
    Number.isInteger(value) &&
    (min === undefined || value >= min) &&
    (max === undefined || value <= max)
      ? true
      : `Invalid ${flagName}: ${String(value)}. Must be ${expected}.`;
}

/**
 * Builds a parameter validator that accepts only one of the given strings.
 *
 * @param flagName - Flag name shown in the error message (e.g. `'--output-format'`)
 * @param allowed - The accepted values, listed in this order in the error message
 * @returns A validator usable in `GOConfigParameterOptions.validator`
 *
 * @example
 * ```typescript
 * { name: 'output.format', type: GOConfigParameterType.STRING, validator: oneOfValidator('--output-format', GO_EXPORT_FORMATS) }
 * ```
 */
export function oneOfValidator(flagName: string, allowed: ReadonlyArray<string>): GOConfigParameterValidator {
  const accepted = new Set(allowed);
  const listed = allowed.join(', ');

  return (value: GOConfigParameterValue): boolean | string =>
    typeof value === 'string' && accepted.has(value)
      ? true
      : `Invalid ${flagName}: "${String(value)}". Valid: ${listed}.`;
}
