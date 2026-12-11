import { navigateFieldPath } from '@pagopa/go-common/json';
import { isPlainObject, isString } from '@pagopa/go-common/utils';

/**
 * Legge una stringa da un oggetto seguendo un percorso a punti (es. `details.generatedAarUrl`).
 *
 * @param source - Oggetto da cui leggere
 * @param fieldPath - Percorso del campo
 * @returns La stringa, oppure `undefined` se il campo manca o non è una stringa
 */
export function readString(source: unknown, fieldPath: string): string | undefined {
  const value = navigateFieldPath(source, fieldPath);
  return isString(value) ? value : undefined;
}

/**
 * Legge un oggetto da un oggetto seguendo un percorso a punti.
 *
 * @param source - Oggetto da cui leggere
 * @param fieldPath - Percorso del campo
 * @returns L'oggetto, oppure `undefined` se il campo manca o non è un oggetto
 */
export function readRecord(source: unknown, fieldPath: string): Record<string, unknown> | undefined {
  const value = navigateFieldPath(source, fieldPath);
  return isPlainObject(value) ? value : undefined;
}

/**
 * Legge un elenco di oggetti da un oggetto seguendo un percorso a punti, scartando gli elementi che non sono oggetti.
 *
 * @param source - Oggetto da cui leggere
 * @param fieldPath - Percorso del campo
 * @returns Gli oggetti dell'elenco, vuoto se il campo manca o non è un elenco
 */
export function readRecords(source: unknown, fieldPath: string): ReadonlyArray<Record<string, unknown>> {
  const value = navigateFieldPath(source, fieldPath);
  return Array.isArray(value) ? value.filter(isPlainObject) : [];
}

/**
 * Estrae l'IUN da un requestId o da una stringa contenente uno IUN.
 * Gestisce i formati:
 * - Stringhe con prefisso errore: `SAFE_STORAGE_ERROR - PREPARE_ANALOG_DOMICILE.IUN_...`
 * - Request ID con prefisso .IUN_: `PREPARE_ANALOG_DOMICILE.IUN_ABCD-EFGH-1234.ATTEMPT_1`
 * - Request ID con prefisso IUN_: `IUN_ABCD-EFGH-1234.PCRETRY_0`
 * - IUN con prefisso IUN_: `IUN_ABCD-EFGH-1234`
 * - IUN puro: `ABCD-EFGH-1234`
 * - IUN con delimitatori aggiuntivi: `ABCD-EFGH-1234|extra` o `ABCD-EFGH-1234,fileKey`
 *
 * @param input - Il requestId o la riga da elaborare
 * @returns Lo IUN estratto o stringa vuota
 */
export function extractIun(input: string | undefined): string {
  if (!input) {
    return '';
  }
  const trimmed = input.trim();
  if (!trimmed || trimmed.startsWith('#')) {
    return '';
  }

  if (trimmed.includes('IUN_')) {
    const afterIun = trimmed.split('IUN_')[1] ?? '';
    const match = afterIun.match(/^[^.|,\s/]+/);
    return match ? match[0] : '';
  }

  const token = trimmed.split(/[,|\s/]+/)[0] ?? trimmed;
  return token.split('.')[0] ?? token;
}

export function iunFromRid(rid: string | undefined): string {
  return extractIun(rid);
}
