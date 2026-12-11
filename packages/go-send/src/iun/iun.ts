/** Characters that end an IUN inside a longer string: element separators, delimiters and spaces. */
const IUN_AFTER_PREFIX = /^[^.|,\s/]+/;

/** Separators between an IUN and the fields that follow it in a line. */
const LINE_SEPARATORS = /[,|\s/]+/;

/**
 * Extracts the IUN from a requestId, a timelineElementId or an input line.
 *
 * Accepted forms:
 * - after an `IUN_` prefix: `PREPARE_ANALOG_DOMICILE.IUN_ABCD-EFGH-IJKL-202401-X-1.ATTEMPT_0`,
 *   `IUN_ABCD-EFGH-IJKL-202401-X-1.PCRETRY_0`, also with an error prefix such as `SAFE_STORAGE_ERROR - `
 * - a bare IUN, optionally followed by other fields: `ABCD-EFGH-IJKL-202401-X-1|2024-01-15`,
 *   `ABCD-EFGH-IJKL-202401-X-1,fileKey`
 *
 * Comment lines (starting with `#`) yield no IUN. The result is not validated: use `isIun` when the format matters.
 *
 * @param input - RequestId, timelineElementId or line
 * @returns The IUN, or an empty string when the input is empty or a comment
 *
 * @example
 * ```typescript
 * extractIun('PREPARE_ANALOG_DOMICILE.IUN_ABCD-EFGH-IJKL-202401-X-1.ATTEMPT_0'); // 'ABCD-EFGH-IJKL-202401-X-1'
 * extractIun('ABCD-EFGH-IJKL-202401-X-1|2024-01-15'); // 'ABCD-EFGH-IJKL-202401-X-1'
 * ```
 */
export function extractIun(input: string | undefined): string {
  const trimmed = input?.trim() ?? '';
  if (trimmed.startsWith('#')) {
    return '';
  }
  if (trimmed.includes('IUN_')) {
    const afterPrefix = trimmed.split('IUN_')[1] ?? '';
    return IUN_AFTER_PREFIX.exec(afterPrefix)?.[0] ?? '';
  }
  const token = trimmed.split(LINE_SEPARATORS)[0] ?? '';
  return token.split('.')[0] ?? '';
}
