import path from 'node:path';
import type { GOScript } from '@go-automation/go-script';
import { getErrorMessage, hasErrorName } from '@pagopa/go-common/errors';
import { GOCSVListExporter } from '@pagopa/go-common/exporters';
import { navigateFieldPath } from '@pagopa/go-common/json';
import { omitUndefined } from '@pagopa/go-common/utils';
import { getConfinfoS3Service, getCoreDynamoDBService } from '../utils/awsClients.js';
import type {
  FilterGlacierResult,
  GlacierItem,
  RetrieveGlacierResult,
  SendPaperRequestErrorCheckConfig,
} from '../types/index.js';
import { isNotificationOlderThanOneYear } from './verifyNotification.js';
import { readString } from '../utils/get.js';
import { isAarFileKey } from '../utils/notificationDocuments.js';
import { resolveSafestorageBucket } from '../utils/resolveSafestorageBucket.js';

const NOTIFICATIONS_TABLE_NAME = 'pn-Notifications';

/**
 * Legge ed estrae l'elenco degli elementi (IUN, fileKey, sentAt) da file o da array.
 *
 * @param rawItems - Righe `IUN,fileKey[,sentAt]`
 * @param script - Istanza GOScript per segnalare le righe scartate
 * @returns Gli elementi validi
 */
export function parseGlacierItems(rawItems: ReadonlyArray<string>, script: GOScript): GlacierItem[] {
  const result: GlacierItem[] = [];
  for (const rawLine of rawItems) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    const parts = trimmed.split(',');
    if (parts.length >= 2 && parts[0] && parts[1]) {
      result.push({
        iun: parts[0].trim(),
        fileKey: parts[1].trim(),
        ...omitUndefined({ sentAt: parts[2]?.trim() }),
      });
    } else {
      // Riga malformata: formato atteso IUN,fileKey[,sentAt]
      script.logger.warning(`⚠️ Riga ignorata (formato non valido, atteso IUN,fileKey[,sentAt]): "${trimmed}"`);
    }
  }
  return result;
}

/**
 * Chiede la conferma interattiva all'utente prima di avviare le operazioni sul Glacier.
 *
 * @param script - Istanza GOScript
 * @param count - Numero di oggetti da ripristinare
 * @returns boolean `true` se l'utente accetta, `false` se rifiuta o annulla
 */
async function promptUserConfirmation(script: GOScript, count: number): Promise<boolean> {
  const result = await script.prompt.confirm(
    `⚠️  ATTENZIONE: Si sta per avviare il ripristino da S3 Glacier per ${count} documenti AAR (notifiche > 1 anno).\nVuoi procedere con il restore da Glacier?`,
    false,
  );
  return result ?? false;
}

/**
 * Filtra gli elementi Glacier ammettendo SOLO file denominati AAR e con notifica più vecchia di 1 anno.
 */
async function filterGlacierEligibleItems(
  script: GOScript,
  config: SendPaperRequestErrorCheckConfig,
  items: GlacierItem[],
): Promise<FilterGlacierResult> {
  const logger = script.logger;
  const eligibleItems: GlacierItem[] = [];
  const failedItems: GlacierItem[] = [];
  let errorCount = 0;

  for (const item of items) {
    // 1. Controllo denominazione AAR
    if (!isAarFileKey(item.fileKey)) {
      logger.warning(`File scartato da Glacier (non è un file AAR): ${item.fileKey}`);
      continue;
    }

    // 2. Controllo età notifica (> 1 anno)
    let sentAt = item.sentAt;
    if (!sentAt && item.iun && item.iun !== 'N/A') {
      try {
        const dynamoDbService = getCoreDynamoDBService(script, config);
        const notifItems = await dynamoDbService.query(NOTIFICATIONS_TABLE_NAME, 'iun = :val', {
          ':val': { S: item.iun },
        });
        if (notifItems.length > 0 && notifItems[0]) {
          sentAt = readString(notifItems[0], 'sentAt');
        }
      } catch (err: unknown) {
        // 🔥 PROPAGAZIONE / CONTEGGIO ERRORE DYNAMODB:
        errorCount++;
        failedItems.push(item);
        logger.error(
          `❌ IUN ${item.iun}: Errore DynamoDB durante query ${NOTIFICATIONS_TABLE_NAME}: ${getErrorMessage(err)}`,
        );
        continue;
      }
    }

    // 3. Verifica sentAt (se non presente ma senza errori di query, es. non trovata)
    if (!sentAt) {
      logger.warning(
        `IUN ${item.iun}: data sentAt non disponibile per AAR ${item.fileKey}. Impossibile confermare età > 1 anno, file scartato dal restore Glacier.`,
      );
      continue;
    }

    // 4. Controllo età > 1 anno
    const older1Y = isNotificationOlderThanOneYear(sentAt);
    if (!older1Y) {
      logger.info(
        `IUN ${item.iun}: AAR ${item.fileKey} appartiene a notifica non più vecchia di 1 anno (sentAt: ${sentAt}). Skip Glacier (attivo in S3).`,
      );
      continue;
    }
    eligibleItems.push(item);
  }

  return { eligibleItems, failedItems, errorCount };
}

/**
 * Salva in `glacier_failed.csv` gli elementi il cui ripristino o la cui verifica è fallita.
 */
async function saveFailedGlacierItems(script: GOScript, outputDir: string, failedItems: GlacierItem[]): Promise<void> {
  if (failedItems.length === 0) return;
  try {
    const failedFilePath = path.join(outputDir, 'glacier_failed.csv');
    await new GOCSVListExporter<Record<string, unknown>>({ outputPath: failedFilePath }).export(
      failedItems.map((item) => ({ iun: item.iun, fileKey: item.fileKey, sentAt: item.sentAt ?? '' })),
    );
    script.logger.info(`💾 Elementi Glacier falliti salvati in: ${failedFilePath}`);
  } catch (err) {
    script.logger.warning(`Impossibile salvare il file glacier_failed.csv: ${getErrorMessage(err)}`);
  }
}

/**
 * Avvia il ripristino da Glacier degli AAR di notifiche più vecchie di un anno, dopo la conferma dell'utente.
 *
 * @param script - Istanza GOScript per logging, prompt e client AWS
 * @param rawItems - Righe `IUN,fileKey[,sentAt]`
 * @param outputDir - Cartella di output dell'esecuzione
 * @returns Esito dei ripristini
 */
export async function retrieveGlacierS3(
  script: GOScript,
  rawItems: ReadonlyArray<string>,
  outputDir: string,
): Promise<RetrieveGlacierResult> {
  const config = await script.getConfiguration<SendPaperRequestErrorCheckConfig>();
  const logger = script.logger;
  const s3Service = getConfinfoS3Service(script, config);

  const parsedItems = parseGlacierItems(rawItems, script);

  if (parsedItems.length === 0) {
    logger.warning('Nessun elemento valido fornito per il restore da Glacier S3.');
    return {
      totalItems: 0,
      skippedByUser: false,
      restoredCount: 0,
      alreadyInProgressCount: 0,
      alreadyAvailableCount: 0,
      errorsCount: 0,
    };
  }

  // Filtra rigorosamente solo AAR di notifiche > 1 anno
  const {
    eligibleItems,
    failedItems: filterFailedItems,
    errorCount: filterErrors,
  } = await filterGlacierEligibleItems(script, config, parsedItems);

  let errorsCount = filterErrors;
  const failedItems: GlacierItem[] = [...filterFailedItems];

  // Se nessun elemento è idoneo, verifichiamo se è a causa di errori o semplicemente nessun dato
  if (eligibleItems.length === 0) {
    if (errorsCount > 0) {
      logger.error(`Verifica Glacier terminata con ${errorsCount} errori (nessun file idoneo elaborabile).`);
      await saveFailedGlacierItems(script, outputDir, failedItems);
    } else {
      logger.info('Nessun file AAR con notifica più vecchia di 1 anno da ripristinare da Glacier. Step completato.');
    }
    return {
      totalItems: parsedItems.length,
      skippedByUser: false,
      restoredCount: 0,
      alreadyInProgressCount: 0,
      alreadyAvailableCount: 0,
      errorsCount,
      failedItems,
    };
  }

  // Chiede conferma all'utente se non in modalità force
  if (!config.force) {
    const userConfirmed = await promptUserConfirmation(script, eligibleItems.length);
    if (!userConfirmed) {
      logger.info("Ripristino da Glacier annullato dall'utente.");
      return {
        totalItems: eligibleItems.length,
        skippedByUser: true,
        restoredCount: 0,
        alreadyInProgressCount: 0,
        alreadyAvailableCount: 0,
        errorsCount,
        failedItems,
      };
    }
  }

  const bucketName = await resolveSafestorageBucket(script, config, config.bucket);
  const expirationDays = config.glacierExpirationDays ?? 7;
  const tier = config.glacierTier ?? 'Standard';

  let restoredCount = 0;
  let alreadyInProgressCount = 0;
  let alreadyAvailableCount = 0;

  for (const item of eligibleItems) {
    try {
      const { httpStatusCode: statusCode } = await s3Service.restoreObject(
        bucketName,
        item.fileKey,
        expirationDays,
        tier,
      );

      if (statusCode === 202) {
        // Restore appena avviato
        restoredCount++;
      } else if (statusCode === 200) {
        // Già disponibile da restore precedente
        alreadyAvailableCount++;
      } else if (statusCode === 409) {
        alreadyInProgressCount++;
      } else if (statusCode === 403) {
        // Già in active tier
        alreadyAvailableCount++;
      } else {
        // Errore: status inatteso
        errorsCount++;
        failedItems.push(item);
        logger.error(
          `❌ IUN ${item.iun}: Restore status inatteso: HTTP ${statusCode ?? 'undefined'} per ${item.fileKey}`,
        );
      }
    } catch (err: unknown) {
      if (navigateFieldPath(err, '$metadata.httpStatusCode') === 409 || hasErrorName(err, 'RestoreAlreadyInProgress')) {
        alreadyInProgressCount++;
      } else if (hasErrorName(err, 'ObjectAlreadyInActiveTierError')) {
        alreadyAvailableCount++;
      } else {
        errorsCount++;
        failedItems.push(item);
        logger.error(`❌ IUN ${item.iun}: Errore durante restore: ${getErrorMessage(err)}`);
      }
    }
  }

  // Se ci sono stati elementi falliti (sia da DynamoDB che da S3), esportali
  if (failedItems.length > 0) {
    await saveFailedGlacierItems(script, outputDir, failedItems);
  }

  return {
    totalItems: parsedItems.length,
    skippedByUser: false,
    restoredCount,
    alreadyInProgressCount,
    alreadyAvailableCount,
    errorsCount,
    failedItems,
  };
}
