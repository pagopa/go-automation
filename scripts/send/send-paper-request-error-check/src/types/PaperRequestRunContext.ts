import type { GOScript } from '@go-automation/go-script';
import type { NotificationDataCache } from '../libs/notificationDataCache.js';
import type { PaperRequestReporter } from '../libs/reporter.js';
import type { PaperRequestAwsServices } from '../utils/awsClients.js';
import type { SendPaperRequestErrorCheckConfig } from './SendPaperRequestErrorCheckConfig.js';

/**
 * Contesto di una esecuzione, creato in main e passato a ogni passo
 */
export interface PaperRequestRunContext {
  readonly script: GOScript;
  readonly config: SendPaperRequestErrorCheckConfig;
  readonly outputDir: string;
  readonly reporter: PaperRequestReporter;
  readonly aws: PaperRequestAwsServices;
  readonly notifications: NotificationDataCache;
}
