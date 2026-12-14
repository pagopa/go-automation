import { readRecords, readString } from './get.js';

/**
 * Estrae le chiavi SafeStorage degli allegati di una notifica di pn-Notifications:
 * i documenti (`documents[].ref.key`) e i modelli PagoPA dei destinatari
 * (`recipients[].payments[].pagoPaForm.ref.key`).
 *
 * @param notification - Notifica letta da pn-Notifications
 * @returns Le chiavi degli allegati, nell'ordine in cui compaiono
 */
export function extractAttachmentKeys(notification: unknown): string[] {
  const keys: string[] = [];
  for (const doc of readRecords(notification, 'documents')) {
    const key = readString(doc, 'ref.key');
    if (key) {
      keys.push(key);
    }
  }
  for (const recipient of readRecords(notification, 'recipients')) {
    for (const payment of readRecords(recipient, 'payments')) {
      const key = readString(payment, 'pagoPaForm.ref.key');
      if (key) {
        keys.push(key);
      }
    }
  }
  return keys;
}

/**
 * Verifica se una chiave file appartiene a un documento AAR (Avviso di Avvenuta Ricezione).
 *
 * @param fileKey - Chiave SafeStorage del file
 * @returns `true` se la chiave indica un AAR o un atto opponibile
 */
export function isAarFileKey(fileKey: string): boolean {
  const upper = fileKey.toUpperCase();
  return upper.includes('AAR') || upper.includes('LEGAL_FACT');
}
