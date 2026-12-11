/**
 * Struttura delle metriche di report finale per l'elaborazione
 */
export interface PaperRequestMetrics {
  readonly totalInitialRequestIds: number;
  readonly canceledCount: number;
  readonly perfectedCount: number;
  readonly viewedCount: number;
  readonly refinedCount: number;
  readonly invalidAttachmentsCount: number;
  readonly toResubmitCount: number;
  readonly withFeedback: number;
  readonly withoutFeedback: number;
  readonly failedFeedbackCount: number;
  readonly glacierRestoredCount: number;
  readonly attachmentsFoundCount: number;
  readonly validPdfCount: number;
  readonly invalidPdfCount: number;
  readonly timelinesFetchedCount: number;
  readonly glacierEligibleAarCount: number;
  readonly pdfEligibleAttachmentsCount: number;
  readonly skippedAttachmentsDeleteMarkerCount: number;
  readonly skippedAarActiveTierCount: number;
  readonly errorsCount: number;
}
