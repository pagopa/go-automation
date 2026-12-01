/**
 * Positive Integer Validator
 */

import type { GOConfigParameterValidator, GOConfigParameterValue } from '@go-automation/go-script';

/**
 * Builds a CLI parameter validator that accepts only positive integers (>= 1).
 *
 * @param flagName - Flag name shown in the error message (e.g. `'--limit'`)
 * @returns A validator usable in `GOConfigParameterOptions.validator`
 */
export function positiveIntegerValidator(flagName: string): GOConfigParameterValidator {
  return (value: GOConfigParameterValue): boolean | string =>
    typeof value === 'number' && Number.isInteger(value) && value >= 1
      ? true
      : `Invalid ${flagName}: ${String(value)}. Must be a positive integer.`;
}
