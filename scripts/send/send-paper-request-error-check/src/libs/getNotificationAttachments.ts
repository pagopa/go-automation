import path from 'node:path';
import { extractIun } from '@go-automation/go-send';
import type { AWSS3Service } from '@pagopa/go-aws/s3';
import { getErrorMessage } from '@pagopa/go-common/errors';
import { GOCSVListExporter, GOFileListExporter } from '@pagopa/go-common/exporters';
import type { GetNotificationAttachmentsResult, S3ObjectState } from '../types/index.js';
import type { PaperRequestRunContext } from '../types/PaperRequestRunContext.js';
import { readString } from '../utils/get.js';
import { extractAttachmentKeys } from '../utils/notificationDocuments.js';

/** Tabella DynamoDB dei documenti SafeStorage */
const SS_DOCUMENTI_TABLE_NAME = 'pn-SsDocumenti';

/**
 * Recupera lo stato dell'oggetto su S3 SafeStorage (versioni e delete markers).
 */
async function checkS3ObjectState(
  s3Service: AWSS3Service,
  bucket: string,
  documentKey: string,
): Promise<S3ObjectState> {
  try {
    const entries = await s3Service.listObjectVersions(bucket, documentKey);

    if (entries.length === 0) {
      return { found: false, hasDeleteMarker: false };
    }

    const latestDeleteMarker = entries.find((e) => e.isDeleteMarker && e.isLatest);
    const latestVersion = entries.find((e) => !e.isDeleteMarker && e.isLatest);

    if (latestDeleteMarker) {
      return { found: true, hasDeleteMarker: true };
    } else if (latestVersion) {
      return { found: true, hasDeleteMarker: false };
    } else {
      return { found: false, hasDeleteMarker: false };
    }
  } catch (error) {
    return { found: false, hasDeleteMarker: false, error };
  }
}

/**
 * Esegue la verifica e il ripristino opzionale degli allegati di notifica via IUN.
 *
 * @param ctx - Contesto dell'esecuzione
 * @param iuns - Elenco degli IUN da elaborare
 * @returns Risultati dell'elaborazione
 */
export async function getNotificationAttachments(
  ctx: PaperRequestRunContext,
  iuns: ReadonlyArray<string>,
): Promise<GetNotificationAttachmentsResult> {
  const { outputDir } = ctx;
  const s3Service = ctx.aws.confinfoS3();
  const confinfoDynamoDBService = ctx.aws.confinfoDynamoDB();
  const logger = ctx.script.logger;

  const timestamp = new Date().toISOString().replace(/:/g, '-').replace('.', '-');

  const bucket = await ctx.aws.safestorageBucket();
  logger.info(`Bucket SafeStorage di riferimento: ${bucket}`);

  const csvStream = await new GOCSVListExporter<Record<string, unknown>>({
    outputPath: path.join(outputDir, `notification_attachments_${timestamp}.csv`),
  }).exportStream();
  const notFoundNotificationsStream = await new GOFileListExporter({
    outputPath: path.join(outputDir, `not_found_notifications_${timestamp}.txt`),
  }).exportStream();
  const notFoundAttachmentsStream = await new GOCSVListExporter<Record<string, unknown>>({
    outputPath: path.join(outputDir, `not_found_attachments_${timestamp}.csv`),
  }).exportStream();
  const errorAttachmentsStream = await new GOCSVListExporter<Record<string, unknown>>({
    outputPath: path.join(outputDir, `error_attachments_${timestamp}.csv`),
  }).exportStream();

  let notificationsFound = 0;
  let notificationsNotFound = 0;
  let attachmentsFound = 0;
  let attachmentsNotFound = 0;
  let deleteMarkersFound = 0;
  const dynamoUpdateErrors = 0;
  let errorsCount = 0;

  for (let i = 0; i < iuns.length; i++) {
    const iun = extractIun(iuns[i]);
    if (!iun) continue;

    logger.info(`[${i + 1}/${iuns.length}] Elaborazione IUN: ${iun}`);

    try {
      // 1. Notifica da pn-Notifications
      const notif = await ctx.notifications.notification(iun);
      if (!notif) {
        notificationsNotFound++;
        await notFoundNotificationsStream.append(iun);
        logger.warning(`Notifica non trovata per IUN ${iun}`);
        continue;
      }

      notificationsFound++;

      // 1. Allegati della notifica (documents + pagoPaForm), senza chiavi ripetute
      const uniqueAttachmentKeys = [...new Set(extractAttachmentKeys(notif))];
      if (uniqueAttachmentKeys.length === 0) {
        attachmentsNotFound++;
        await notFoundAttachmentsStream.append({ IUN: iun, Attachment: '' });
        logger.warning(`Nessun allegato trovato (documents o pagoPaForm) per IUN ${iun}`);
        continue;
      }
      // 2. Loop di verifica per ciascun allegato (S3 + pn-SsDocumenti)
      for (const documentKey of uniqueAttachmentKeys) {
        // Controllo S3
        const s3State = await checkS3ObjectState(s3Service, bucket, documentKey);
        if (s3State.error) {
          errorsCount++;
          const errorMessage = getErrorMessage(s3State.error);
          logger.error(`Errore S3 per IUN ${iun} (Key: ${documentKey}): ${errorMessage}`);
          await errorAttachmentsStream.append({ IUN: iun, Attachment: documentKey, error: errorMessage });
          continue;
        }
        if (!s3State.found) {
          attachmentsNotFound++;
          await notFoundAttachmentsStream.append({ IUN: iun, Attachment: documentKey });
          logger.warning(`Allegato non trovato su S3 per IUN ${iun} (Key: ${documentKey})`);
          continue;
        }
        if (s3State.hasDeleteMarker) {
          deleteMarkersFound++;
          attachmentsNotFound++;
          await notFoundAttachmentsStream.append({ IUN: iun, Attachment: documentKey });
          logger.warning(`Allegato con Delete Marker su S3 per IUN ${iun} (Key: ${documentKey})`);
          continue;
        }
        // Controllo pn-SsDocumenti
        const docItems = await confinfoDynamoDBService.query(SS_DOCUMENTI_TABLE_NAME, 'documentKey = :val', {
          ':val': { S: documentKey },
        });
        let documentLogicalState = 'UNKNOWN';
        let documentState = 'UNKNOWN';
        if (docItems.length > 0) {
          const docObj = docItems[0];
          if (docObj) {
            documentLogicalState = readString(docObj, 'documentLogicalState') ?? 'UNKNOWN';
            documentState = readString(docObj, 'documentState') ?? 'UNKNOWN';
          }
        }
        attachmentsFound++;
        await csvStream.append({
          IUN: iun,
          Attachment: documentKey,
          documentLogicalState,
          documentState,
          hasDeleteMarker: s3State.hasDeleteMarker,
        });
      }
    } catch (err: unknown) {
      errorsCount++;
      logger.error(`Errore nell'elaborazione dell'IUN ${iun}: ${getErrorMessage(err)}`);
    }
  }

  logger.info(`Elaborazione Get Attachments completata`);

  await csvStream.close();
  await notFoundNotificationsStream.close();
  await notFoundAttachmentsStream.close();
  await errorAttachmentsStream.close();

  return {
    totalProcessed: iuns.length,
    notificationsFound,
    notificationsNotFound,
    attachmentsFound,
    attachmentsNotFound,
    deleteMarkersFound,
    dynamoUpdateErrors,
    errorsCount,
  };
}
