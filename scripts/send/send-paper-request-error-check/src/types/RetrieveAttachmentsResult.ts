/**
 * Risultati dell'elaborazione per il recupero degli allegati e AAR da IUN
 */
export interface RetrieveAttachmentsResult {
  readonly totalIuns: number;
  readonly attachmentsExtractedCount: number;
  readonly aarsExtractedCount: number;
  readonly errorsCount: number;
  readonly glacierEligibleAarKeys: ReadonlyArray<string>;
  readonly validPdfAttachmentKeys: ReadonlyArray<string>;
  readonly skippedAttachmentsDeleteMarkerCount: number;
  readonly skippedAarActiveTierCount: number;
}
