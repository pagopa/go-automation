/**
 * Risultati dell'elaborazione per la validazione dei magic bytes dei PDF su S3
 */
export interface PdfValidationResult {
  readonly totalChecked: number;
  readonly validPdfCount: number;
  readonly invalidPdfCount: number;
  readonly errorCount: number;
}
