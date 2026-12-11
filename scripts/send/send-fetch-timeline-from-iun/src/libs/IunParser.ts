/**
 * IUN Parser - Parses IUNs from various input formats
 */

import { extractIun, type SENDParsedIun } from '@go-automation/go-send';

/**
 * Parses a raw line into a SENDParsedIun object
 *
 * Handles two formats:
 * - Simple IUN: "ABCD-1234-5678"
 * - IUN with date filter: "ABCD-1234-5678|2024-01-15"
 * - IUN embedded in filename: "IUN_ABCD-1234-5678.RECINDEX_0.xml"
 *
 * @param line - Raw line from input file
 * @returns SENDParsedIun object with iun and optional dateFilter
 *
 * @example
 * ```typescript
 * const parsed = parseIunLine('ABCD-1234-5678|2024-01-15');
 * // { iun: 'ABCD-1234-5678', dateFilter: '2024-01-15' }
 * ```
 */
function parseIunLine(line: string): SENDParsedIun {
  const [iunField = '', dateField] = line.trim().split('|');
  return { iun: extractIun(iunField), dateFilter: dateField?.trim() ?? null };
}

/**
 * Parses multiple lines and returns unique SENDParsedIun objects
 *
 * Filters out empty lines and duplicates based on the full IUN|date string.
 * Complexity: O(N) where N is the number of lines
 *
 * @param lines - Array of raw lines from input file
 * @returns Array of unique SENDParsedIun objects
 *
 * @example
 * ```typescript
 * const lines = ['IUN1', 'IUN2|2024-01-15', 'IUN1'];
 * const parsed = parseIunLines(lines);
 * // Returns 2 unique SENDParsedIun objects
 * ```
 */
export function parseIunLines(lines: ReadonlyArray<string>): ReadonlyArray<SENDParsedIun> {
  const seen = new Set<string>();
  const result: SENDParsedIun[] = [];

  for (const line of lines) {
    const parsed = parseIunLine(line);
    const key = `${parsed.iun}|${parsed.dateFilter ?? ''}`;
    if (parsed.iun === '' || seen.has(key)) {
      continue;
    }
    seen.add(key);
    result.push(parsed);
  }

  return result;
}
