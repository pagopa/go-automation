/**
 * Modalità di esecuzione dello script:
 * - `all`: esegue la pipeline completa di controllo ed elaborazione
 * - `check-feedback`: verifica eventi SEND_ANALOG_FEEDBACK da requestId
 * - `get-attachments`: verifica e ripristino allegati notifiche
 * - `retrieve-attachments`: recupera allegati e AAR da IUN
 * - `retrieve-glacier`: effettua il restore da S3 Glacier
 * - `validate-pdf`: convalida i magic bytes dei PDF su S3
 * - `fetch-timelines`: scarica le timeline da DynamoDB per IUN
 * - `verify-pcretry`: verifica PCRETRY su pn-EcRichiesteMetadati (account confinfo)
 */
export type ExecutionMode =
  | 'all'
  | 'check-feedback'
  | 'get-attachments'
  | 'retrieve-attachments'
  | 'retrieve-glacier'
  | 'validate-pdf'
  | 'fetch-timelines'
  | 'verify-pcretry';
