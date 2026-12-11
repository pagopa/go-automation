import path from 'node:path';
import type { GOScript } from '@go-automation/go-script';
import type { AWSS3Service } from '@pagopa/go-aws/s3';
import { getErrorMessage } from '@pagopa/go-common/errors';
import { GOCSVListExporter, GOFileListExporter } from '@pagopa/go-common/exporters';
import { getConfinfoS3Service, getConfinfoDynamoDBService, getCoreDynamoDBService } from '../utils/awsClients.js';
import type { SendPaperRequestErrorCheckConfig, GetNotificationAttachmentsResult } from '../types/index.js';
import { iunFromRid, readRecords, readString } from '../utils/get.js';
import { resolveSafestorageBucket } from '../utils/resolveSafestorageBucket.js';

/** Tabelle DynamoDB coinvolte */
const NOTIFICATIONS_TABLE_NAME = 'pn-Notifications';
const SS_DOCUMENTI_TABLE_NAME = 'pn-SsDocumenti';

interface S3ObjectState {
  readonly found: boolean;
  readonly hasDeleteMarker: boolean;
  readonly error?: unknown;
}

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
 * @param script - Istanza di GOScript per logging e client AWS
 * @param iuns - Elenco degli IUN da elaborare
 * @param outputDir - Cartella di output dell'esecuzione
 * @returns Risultati dell'elaborazione
 */
export async function getNotificationAttachments(
  script: GOScript,
  iuns: ReadonlyArray<string>,
  outputDir: string,
): Promise<GetNotificationAttachmentsResult> {
  const config = await script.getConfiguration<SendPaperRequestErrorCheckConfig>();
  const dynamoDbService = getCoreDynamoDBService(script, config);
  const s3Service = getConfinfoS3Service(script, config);
  const logger = script.logger;

  const timestamp = new Date().toISOString().replace(/:/g, '-').replace('.', '-');

  // Risoluzione bucket di destinazione tramite servizio S3 di common
  const bucket = await resolveSafestorageBucket(script, config, config.bucket);
  logger.info(`Bucket SafeStorage di riferimento: ${bucket}`);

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
    //const iun = iuns[i]?.trim();
    const iun = iunFromRid(iuns[i]);
    if (!iun) continue;

    logger.info(`[${i + 1}/${iuns.length}] Elaborazione IUN: ${iun}`);

    try {
      // 1. Query notifica via DynamoDB Service
      const items = await dynamoDbService.query(NOTIFICATIONS_TABLE_NAME, 'iun = :val', {
        ':val': { S: iun },
      });

      if (items.length === 0) {
        notificationsNotFound++;
        await notFoundNotificationsStream.append(iun);
        logger.warning(`Notifica non trovata per IUN ${iun}`);
        continue;
      }

      notificationsFound++;
      const notif = items[0];
      if (!notif) continue;

      // 1. Estrazione di tutti gli allegati: documents + recipients[].payments[].pagoPaForm
      const attachmentKeys: string[] = [];
      // Allegati principali (documents)
      for (const doc of readRecords(notif, 'documents')) {
        const documentKey = readString(doc, 'ref.key');
        if (documentKey) {
          attachmentKeys.push(documentKey);
        }
      }
      // Modelli PagoPA dei destinatari (recipients -> payments -> pagoPaForm)
      for (const recipient of readRecords(notif, 'recipients')) {
        for (const payment of readRecords(recipient, 'payments')) {
          const key = readString(payment, 'pagoPaForm.ref.key');
          if (key) {
            attachmentKeys.push(key);
          }
        }
      }
      // Deduplica eventuali chiavi ripetute
      const uniqueAttachmentKeys = [...new Set(attachmentKeys)];
      if (uniqueAttachmentKeys.length === 0) {
        attachmentsNotFound++;
        await notFoundAttachmentsStream.append({ IUN: iun, Attachment: '' });
        logger.warning(`Nessun allegato trovato (documents o pagoPaForm) per IUN ${iun}`);
        continue;
      }
      const confinfoDynamoDBService = getConfinfoDynamoDBService(script, config);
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
