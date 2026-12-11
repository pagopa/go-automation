import path from 'node:path';
import { extractIun } from '@go-automation/go-send';
import { getErrorMessage } from '@pagopa/go-common/errors';
import { GOCSVListExporter, GOJSONListExporter, type GOListExporterStreamWriter } from '@pagopa/go-common/exporters';
import { omitUndefined } from '@pagopa/go-common/utils';
import type { NotificationAarData, NotificationAttachmentsData, RetrieveAttachmentsResult } from '../types/index.js';
import type { PaperRequestRunContext } from '../types/PaperRequestRunContext.js';
import { readString } from '../utils/get.js';
import { extractAttachmentKeys } from '../utils/notificationDocuments.js';
import type { NotificationDataCache } from './notificationDataCache.js';
import { isNotificationOlderThanOneYear, isNotificationExcluded } from './verifyNotification.js';

/**
 * Recupera le chiavi S3 degli allegati e la data di invio (sentAt) per una notifica da pn-Notifications.
 */
async function retrieveNotificationAttachments(
  notifications: NotificationDataCache,
  iun: string,
  attachmentsStream: GOListExporterStreamWriter<Record<string, unknown>>,
): Promise<NotificationAttachmentsData> {
  const notif = await notifications.notification(iun);
  if (!notif) {
    return { attachmentKeys: [] };
  }

  const sentAt = readString(notif, 'sentAt');
  const attachmentKeys = extractAttachmentKeys(notif);

  await attachmentsStream.append({ iun, sentAt, attachments: attachmentKeys });

  return { attachmentKeys, ...omitUndefined({ sentAt }) };
}

/**
 * Recupera i documenti AAR (AAR_GENERATION) e la lista eventi timeline per un IUN da pn-Timelines.
 */
async function retrieveAARs(
  notifications: NotificationDataCache,
  iun: string,
  aarStream: GOListExporterStreamWriter<Record<string, unknown>>,
): Promise<NotificationAarData> {
  const { notificationSentAt, timeline } = await notifications.timeline(iun);

  const aarKeys: string[] = [];
  for (const element of timeline) {
    if (element.category !== 'AAR_GENERATION') continue;
    const generatedAarUrl = readString(element.record, 'details.generatedAarUrl');
    if (generatedAarUrl) {
      const legalFactKey = generatedAarUrl.replace('safestorage://', '');
      await aarStream.append({ IUN: iun, fileKey: legalFactKey });
      aarKeys.push(legalFactKey);
    }
  }

  return {
    aarKeys,
    timelineEvents: timeline,
    ...omitUndefined({ notificationSentAt: notificationSentAt ?? undefined }),
  };
}

/**
 * Modulo per il recupero massivo e classificazione di allegati ed AAR via IUN.
 *
 * @param ctx - Contesto dell'esecuzione
 * @param iuns - Elenco degli IUN da elaborare
 * @returns Risultati dell'estrazione (allegati ed AAR con separazione Glacier e Validazione PDF)
 */
export async function retrieveAttachmentsFromIun(
  ctx: PaperRequestRunContext,
  iuns: ReadonlyArray<string>,
): Promise<RetrieveAttachmentsResult> {
  const { outputDir, notifications } = ctx;
  const logger = ctx.script.logger;

  const csvStream = async (fileName: string): Promise<GOListExporterStreamWriter<Record<string, unknown>>> =>
    new GOCSVListExporter<Record<string, unknown>>({ outputPath: path.join(outputDir, fileName) }).exportStream();

  const attachmentsStream = await new GOJSONListExporter<Record<string, unknown>>({
    outputPath: path.join(outputDir, 'attachments.jsonl'),
    jsonl: true,
  }).exportStream();
  const aarStream = await csvStream('aar.csv');
  const glacierEligibleStream = await csvStream('glacier_eligible_aar.csv');
  const validPdfAttachmentsStream = await csvStream('pdf_validation_eligible_attachments.csv');
  const skippedAttachmentsStream = await csvStream('skipped_attachments_delete_marker.csv');

  let attachmentsExtractedCount = 0;
  let aarsExtractedCount = 0;
  let errorsCount = 0;

  const glacierEligibleAarKeys: string[] = [];
  const validPdfAttachmentKeys: string[] = [];
  let skippedAttachmentsDeleteMarkerCount = 0;
  let skippedAarActiveTierCount = 0;

  logger.info(`Inizio recupero e analisi allegati ed AAR per ${iuns.length} IUN...`);

  for (let i = 0; i < iuns.length; i++) {
    const iun = extractIun(iuns[i]);
    if (!iun) continue;

    logger.info(`[${i + 1}/${iuns.length}] Recupero per IUN: ${iun}`);

    try {
      const attData = await retrieveNotificationAttachments(notifications, iun, attachmentsStream);
      const aarData = await retrieveAARs(notifications, iun, aarStream);

      const effectiveSentAt = attData.sentAt ?? aarData.notificationSentAt;
      const isOlder1Y = isNotificationOlderThanOneYear(effectiveSentAt);
      const exclusionResult = isNotificationExcluded(aarData.timelineEvents);

      attachmentsExtractedCount += attData.attachmentKeys.length;
      aarsExtractedCount += aarData.aarKeys.length;

      // 1. Elaborazione Documenti AAR
      for (const k of aarData.aarKeys) {
        const itemLine = `${iun},${k}`;

        if (isOlder1Y) {
          glacierEligibleAarKeys.push(`${itemLine},${effectiveSentAt ?? 'UNKNOWN'}`);
          await glacierEligibleStream.append({ IUN: iun, fileKey: k, sentAt: effectiveSentAt ?? 'UNKNOWN' });
        } else {
          skippedAarActiveTierCount++;
          if (!exclusionResult.excluded) {
            validPdfAttachmentKeys.push(itemLine);
            await validPdfAttachmentsStream.append({ IUN: iun, fileKey: k });
          }
        }
      }

      // 2. Elaborazione Allegati Notifica
      for (const k of attData.attachmentKeys) {
        const itemLine = `${iun},${k}`;

        if (!exclusionResult.excluded) {
          validPdfAttachmentKeys.push(itemLine);
          await validPdfAttachmentsStream.append({ IUN: iun, fileKey: k });
        } else {
          skippedAttachmentsDeleteMarkerCount++;
          await skippedAttachmentsStream.append({ IUN: iun, fileKey: k, reason: exclusionResult.reason ?? 'EXCLUDED' });
        }
      }
    } catch (err) {
      errorsCount++;
      logger.error(`Errore durante il recupero per IUN ${iun}: ${getErrorMessage(err)}`);
    }
  }

  logger.info(`Estrazione completata`);

  await attachmentsStream.close();
  await aarStream.close();
  await glacierEligibleStream.close();
  await validPdfAttachmentsStream.close();
  await skippedAttachmentsStream.close();

  return {
    totalIuns: iuns.length,
    attachmentsExtractedCount,
    aarsExtractedCount,
    errorsCount,
    glacierEligibleAarKeys,
    validPdfAttachmentKeys,
    skippedAttachmentsDeleteMarkerCount,
    skippedAarActiveTierCount,
  };
}
