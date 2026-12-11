import type { SENDTimelineResult } from '@go-automation/go-send';
import type { PaperRequestAwsServices } from '../utils/awsClients.js';

const NOTIFICATIONS_TABLE_NAME = 'pn-Notifications';

/** Lettura da DynamoDB di un dato di una notifica */
type NotificationDataLoaderFn<T> = () => Promise<T>;

/**
 * Letture di pn-Timelines e pn-Notifications di una esecuzione, fatte una sola volta per IUN:
 * in modalità `all` più passi leggono la stessa notifica. Una lettura fallita non resta in memoria,
 * così il passo successivo la ritenta.
 */
export class NotificationDataCache {
  private readonly timelines = new Map<string, Promise<SENDTimelineResult>>();
  private readonly notifications = new Map<string, Promise<Readonly<Record<string, unknown>> | undefined>>();

  constructor(private readonly aws: PaperRequestAwsServices) {}

  /**
   * Timeline di una notifica, con la riga completa di ogni evento (`record`, compreso `details`).
   *
   * @param iun - IUN della notifica
   * @returns La timeline, ordinata per istante
   */
  async timeline(iun: string): Promise<SENDTimelineResult> {
    return this.remember(this.timelines, iun, async () =>
      this.aws.timelines().queryTimeline({ iun, dateFilter: null }, { includeRecord: true }),
    );
  }

  /**
   * Riga di pn-Notifications di una notifica.
   *
   * @param iun - IUN della notifica
   * @returns La riga, oppure `undefined` se la notifica non esiste
   */
  async notification(iun: string): Promise<Readonly<Record<string, unknown>> | undefined> {
    return this.remember(this.notifications, iun, async () => {
      const items = await this.aws.coreDynamoDB().query(NOTIFICATIONS_TABLE_NAME, 'iun = :val', { ':val': { S: iun } });
      return items[0];
    });
  }

  private async remember<T>(
    cache: Map<string, Promise<T>>,
    iun: string,
    load: NotificationDataLoaderFn<T>,
  ): Promise<T> {
    const cached = cache.get(iun);
    if (cached) return cached;
    const loading = load();
    cache.set(iun, loading);
    loading.catch(() => cache.delete(iun));
    return loading;
  }
}
