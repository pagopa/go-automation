/**
 * Reads the request ids to work on.
 *
 * The page hands this job to a shell pipeline —
 * `tail -n +2 … | tr -d '\r' | cut -d';' -f1 | sort -u` — and the `sort -u` in
 * it is the **only** thing standing between a duplicated row and a shipment
 * extended twice, because the extension adds to the TTL already there. Doing it
 * in the script means it cannot be forgotten, and the duplicates get reported
 * rather than silently collapsed.
 *
 * A CSV is accepted directly, so the pipeline is not needed at all. Nothing is
 * filtered out on the way in: a header row simply comes back `not-found` from
 * the table, which is visible, where a clever filter that guessed wrong would
 * drop a real shipment in silence.
 */

import { GOTextFileImporter } from '@pagopa/go-common/importers';

/** Separators a supplied CSV has been seen to use. */
const SEPARATORS: ReadonlyArray<string> = [';', ','];

/** The header line of the task's CSV, once separators are normalised. */
const KNOWN_HEADER = 'attemptid,iun';

/** What the input file contained. */
export interface RequestIdInput {
  /** The ids to work on, de-duplicated, in first-seen order. */
  readonly requestIds: ReadonlyArray<string>;

  /** How many lines were dropped as repeats of an earlier one. */
  readonly duplicates: number;
}

/** The first field of a line, unquoted and trimmed. */
function firstField(line: string): string {
  let value = line.replace(/\r$/, '').trim();

  for (const separator of SEPARATORS) {
    const index = value.indexOf(separator);
    if (index >= 0) value = value.slice(0, index);
  }

  return value
    .trim()
    .replace(/^"(.*)"$/, '$1')
    .trim();
}

/** Whether a line is the known header: same fields, any case, quoted or not, `;` or `,`. */
function isKnownHeader(line: string): boolean {
  const fields = line
    .replace(/\r$/, '')
    .split(/[;,]/)
    .map((field) =>
      field
        .trim()
        .replace(/^"(.*)"$/, '$1')
        .trim()
        .toLowerCase(),
    );

  return fields.join(',') === KNOWN_HEADER;
}

/**
 * Loads and de-duplicates the request ids.
 *
 * @param inputPath - Path of the text or CSV file
 * @returns The ids and how many duplicates were dropped
 * @throws Error when the file is missing or holds no id
 */
export async function loadRequestIds(inputPath: string): Promise<RequestIdInput> {
  const raw = await new GOTextFileImporter({ inputPath, optional: true }).import();
  if (raw === undefined) throw new Error(`Input file ${inputPath} is missing`);

  const seen = new Set<string>();
  const requestIds: string[] = [];
  let duplicates = 0;

  for (const line of raw.split('\n')) {
    if (isKnownHeader(line)) continue;

    const value = firstField(line);
    if (value === '') continue;

    if (seen.has(value)) {
      duplicates += 1;
      continue;
    }
    seen.add(value);
    requestIds.push(value);
  }

  if (requestIds.length === 0) throw new Error(`Input file ${inputPath} holds no request id`);

  return { requestIds, duplicates };
}
