/**
 * Chiavi degli allegati e data di invio di una notifica letta da pn-Notifications
 */
export interface NotificationAttachmentsData {
  readonly attachmentKeys: ReadonlyArray<string>;
  readonly sentAt?: string;
}
