/**
 * Send Paper Request Error Check - Input Lines Reader
 */

import { GOFileListImporter, GOJSONListImporter } from '@pagopa/go-common/importers';

/**
 * Legge i requestId (da file JSON/NDJSON di estrazione con campo `requestId`)
 * oppure righe testuali (requestId, IUN o chiavi S3) da un file di input specificato.
 *
 * @param filePath - Percorso al file di input
 * @returns Array di requestId o righe lette dal file
 */
export async function readInputLines(filePath?: string): Promise<string[]> {
  if (!filePath) {
    return [];
  }

  const textImporter = new GOFileListImporter({ trim: true, skipEmptyLines: true, commentPrefix: '#' });
  const { items: rawLines } = await textImporter.import(filePath);

  const firstLine = rawLines[0];
  if (!firstLine) {
    return [];
  }

  if (firstLine.startsWith('{') || firstLine.startsWith('[')) {
    const jsonImporter = new GOJSONListImporter<Record<string, unknown>>({ jsonl: 'auto' });
    const { items } = await jsonImporter.import(filePath);
    const requestIds: string[] = [];
    for (const item of items) {
      if (item !== null && typeof item === 'object' && typeof item['requestId'] === 'string') {
        const requestId = item['requestId'].trim();
        if (requestId.length > 0) {
          requestIds.push(requestId);
        }
      }
    }
    return requestIds;
  }

  return rawLines;
}
