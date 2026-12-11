/**
 * Notifiche scartate dal filtro delle timeline, per motivo
 */
export interface NotificationTimelineCounts {
  readonly notificationCanceled: number;
  readonly notificationViewed: number;
  readonly notificationRefined: number;
}
