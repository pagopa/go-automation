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
