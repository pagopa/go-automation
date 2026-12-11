import path from 'node:path';
import type { GOScript } from '@go-automation/go-script';
import type { AWSDynamoDBService } from '@pagopa/go-aws/dynamodb';
import { getErrorMessage } from '@pagopa/go-common/errors';
import { GOCSVListExporter, GOJSONListExporter, type GOListExporterStreamWriter } from '@pagopa/go-common/exporters';
import { omitUndefined } from '@pagopa/go-common/utils';
import { getCoreDynamoDBService } from '../utils/awsClients.js';
import type { SendPaperRequestErrorCheckConfig, RetrieveAttachmentsResult } from '../types/index.js';
import { iunFromRid, readRecords, readString } from '../utils/get.js';
import { isNotificationOlderThanOneYear, isNotificationExcluded, type TimelineEvent } from './verifyNotification.js';

/** Tabelle DynamoDB coinvolte */
const NOTIFICATIONS_TABLE_NAME = 'pn-Notifications';
const TIMELINES_TABLE_NAME = 'pn-Timelines';

interface NotificationAttachmentsData {
  readonly attachmentKeys: string[];
  readonly sentAt?: string | undefined;
}

interface NotificationAarData {
  readonly aarKeys: string[];
  readonly timelineEvents: TimelineEvent[];
  readonly notificationSentAt?: string | undefined;
}

/**
 * Recupera le chiavi S3 degli allegati e la data di invio (sentAt) per una notifica da pn-Notifications.
 */
async function retrieveNotificationAttachments(
  dynamoDbService: AWSDynamoDBService,
  iun: string,
  attachmentsStream: GOListExporterStreamWriter<Record<string, unknown>>,
): Promise<NotificationAttachmentsData> {
  const items = await dynamoDbService.query(NOTIFICATIONS_TABLE_NAME, 'iun = :val', {
    ':val': { S: iun },
  });

  if (items.length === 0) {
    return { attachmentKeys: [] };
  }

  const notif = items[0];
  if (!notif) {
    return { attachmentKeys: [] };
  }

  const sentAt = readString(notif, 'sentAt');
  const attachmentKeys: string[] = [];

  // Documenti notifica
  for (const doc of readRecords(notif, 'documents')) {
    const key = readString(doc, 'ref.key');
    if (key) {
      attachmentKeys.push(key);
    }
  }

  // Modelli PagoPA dei destinatari
  for (const recipient of readRecords(notif, 'recipients')) {
    for (const payment of readRecords(recipient, 'payments')) {
      const key = readString(payment, 'pagoPaForm.ref.key');
      if (key) {
        attachmentKeys.push(key);
      }
    }
  }

  await attachmentsStream.append({ iun, sentAt, attachments: attachmentKeys });

  return {
    attachmentKeys,
    sentAt,
  };
}

/**
 * Recupera i documenti AAR (AAR_GENERATION) e la lista eventi timeline per un IUN da pn-Timelines.
 */
async function retrieveAARs(
  dynamoDbService: AWSDynamoDBService,
  iun: string,
  aarStream: GOListExporterStreamWriter<Record<string, unknown>>,
): Promise<NotificationAarData> {
  const items = await dynamoDbService.query(TIMELINES_TABLE_NAME, 'iun = :val', {
    ':val': { S: iun },
  });

  const aarKeys: string[] = [];
  const timelineEvents: TimelineEvent[] = [];
  let notificationSentAt: string | undefined;

  for (const item of items) {
    notificationSentAt ??= readString(item, 'notificationSentAt');

    const category = readString(item, 'category');
    const timestamp = readString(item, 'timestamp');
    const timelineElementId = readString(item, 'timelineElementId');

    if (category) {
      timelineEvents.push({ category, ...omitUndefined({ timestamp, timelineElementId }) });
    }

    if (category === 'AAR_GENERATION') {
      const generatedAarUrl = readString(item, 'details.generatedAarUrl');

      if (generatedAarUrl) {
        const legalFactKey = generatedAarUrl.replace('safestorage://', '');
        await aarStream.append({ IUN: iun, fileKey: legalFactKey });
        aarKeys.push(legalFactKey);
      }
    }
  }

  return {
    aarKeys,
    timelineEvents,
    notificationSentAt,
  };
}

/**
 * Modulo per il recupero massivo e classificazione di allegati ed AAR via IUN.
 *
 * @param script - Istanza di GOScript per accedere ai client ed al logger
 * @param iuns - Elenco degli IUN da elaborare
 * @param outputDir - Cartella di output dell'esecuzione
 * @returns Risultati dell'estrazione (allegati ed AAR con separazione Glacier e Validazione PDF)
 */
export async function retrieveAttachmentsFromIun(
  script: GOScript,
  iuns: ReadonlyArray<string>,
  outputDir: string,
): Promise<RetrieveAttachmentsResult> {
  const config = await script.getConfiguration<SendPaperRequestErrorCheckConfig>();
  const dynamoDbService = getCoreDynamoDBService(script, config);
  const logger = script.logger;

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

  const extractedKeys: string[] = [];
  const attachmentKeys: string[] = [];
  const aarKeys: string[] = [];
  const glacierEligibleAarKeys: string[] = [];
  const validPdfAttachmentKeys: string[] = [];
  let skippedAttachmentsDeleteMarkerCount = 0;
  let skippedAarActiveTierCount = 0;

  logger.info(`Inizio recupero e analisi allegati ed AAR per ${iuns.length} IUN...`);

  for (let i = 0; i < iuns.length; i++) {
    const iun = iunFromRid(iuns[i]);
    if (!iun) continue;

    logger.info(`[${i + 1}/${iuns.length}] Recupero per IUN: ${iun}`);

    try {
      const attData = await retrieveNotificationAttachments(dynamoDbService, iun, attachmentsStream);
      const aarData = await retrieveAARs(dynamoDbService, iun, aarStream);

      const effectiveSentAt = attData.sentAt ?? aarData.notificationSentAt;
      const isOlder1Y = isNotificationOlderThanOneYear(effectiveSentAt);
      const exclusionResult = isNotificationExcluded(aarData.timelineEvents);

      attachmentsExtractedCount += attData.attachmentKeys.length;
      aarsExtractedCount += aarData.aarKeys.length;

      // 1. Elaborazione Documenti AAR
      for (const k of aarData.aarKeys) {
        const itemLine = `${iun},${k}`;
        extractedKeys.push(itemLine);
        aarKeys.push(itemLine);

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
        extractedKeys.push(itemLine);
        attachmentKeys.push(itemLine);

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
    extractedKeys,
    attachmentKeys,
    aarKeys,
    glacierEligibleAarKeys,
    validPdfAttachmentKeys,
    skippedAttachmentsDeleteMarkerCount,
    skippedAarActiveTierCount,
  };
}
