/**
 * Risultati dell'elaborazione per la verifica e ripristino degli allegati notifica per IUN
 */
export interface GetNotificationAttachmentsResult {
  readonly totalProcessed: number;
  readonly notificationsFound: number;
  readonly notificationsNotFound: number;
  readonly attachmentsFound: number;
  readonly attachmentsNotFound: number;
  readonly deleteMarkersFound: number;
  readonly dynamoUpdateErrors: number;
  readonly errorsCount: number;
}
