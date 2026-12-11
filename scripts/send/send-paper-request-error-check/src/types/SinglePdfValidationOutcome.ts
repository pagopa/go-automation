/**
 * Esito della validazione dei magic bytes di un singolo file S3.
 */
export interface SinglePdfValidationOutcome {
  readonly fileKey: string;
  readonly valid: boolean;
  readonly error?: string;
}
