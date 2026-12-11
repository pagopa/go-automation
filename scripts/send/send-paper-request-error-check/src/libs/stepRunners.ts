/**
 * Send Paper Request Error Check - Step Runners
 */

import type { GOScript } from '@go-automation/go-script';

import type {
  CheckFeedbackResult,
  RetrieveAttachmentsResult,
  SendPaperRequestErrorCheckConfig,
} from '../types/index.js';
import { checkFeedbackFromRequestIds } from './checkFeedback.js';
import { getNotificationAttachments } from './getNotificationAttachments.js';
import { retrieveAttachmentsFromIun } from './retrieveAttachmentsFromIun.js';
import { retrieveGlacierS3 } from './retrieveGlacierS3.js';
import { validateS3Pdfs } from './s3PdfValidator.js';
import { fetchTimelines } from './fetchTimelines.js';
import { verifyPcRetry } from './verifyPcRetry.js';
import { extractIun } from '../utils/get.js';
import type { PaperRequestReporter } from './reporter.js';

/**
 * Passo `check-feedback`: cerca in pn-Timelines il feedback analogico di ogni requestId.
 *
 * @param script - Istanza GOScript per logging e client AWS
 * @param inputLines - Righe di input del passo
 * @param reporter - Raccoglitore delle metriche dell'esecuzione
 * @param outputDir - Cartella di output dell'esecuzione
 * @returns Esito della verifica dei feedback
 */
async function runCheckFeedbackStep(
  script: GOScript,
  inputLines: string[],
  reporter: PaperRequestReporter,
  outputDir: string,
): Promise<CheckFeedbackResult> {
  script.logger.section('Step: Check Analog Feedback');
  if (inputLines.length === 0) {
    script.logger.warning(
      'Nessun file di input fornito (--inputFile / -f) o il file è vuoto. Fornire un file con i requestId da verificare.',
    );
    return {
      totalChecked: 0,
      foundCount: 0,
      notFoundCount: 0,
      failedCount: 0,
      foundRequestIds: [],
      notFoundRequestIds: [],
      failedRequestIds: [],
    };
  }
  const result = await checkFeedbackFromRequestIds(script, inputLines, outputDir);
  reporter.recordCheckFeedback(result);
  const failedMsg = result.failedCount > 0 ? `, ${result.failedCount} falliti` : '';
  script.logger.info(
    `Verifica feedback completata: ${result.foundCount}/${result.totalChecked} con feedback, ${result.notFoundCount} senza feedback${failedMsg}.`,
  );
  return result;
}

/**
 * Passo `get-attachments`: verifica su S3 e su pn-SsDocumenti gli allegati delle notifiche.
 *
 * @param script - Istanza GOScript per logging e client AWS
 * @param inputLines - Righe di input del passo
 * @param reporter - Raccoglitore delle metriche dell'esecuzione
 * @param outputDir - Cartella di output dell'esecuzione
 */
async function runGetAttachmentsStep(
  script: GOScript,
  inputLines: string[],
  reporter: PaperRequestReporter,
  outputDir: string,
): Promise<void> {
  script.logger.section('Step: Check Notification Attachments');
  if (inputLines.length === 0) {
    script.logger.warning('Nessun attachment da scaricare.');
    return;
  }
  const result = await getNotificationAttachments(script, inputLines, outputDir);
  reporter.recordGetNotificationAttachments(result);
  script.logger.info(
    `Risultato Get Attachments: ${result.attachmentsFound} allegati trovati in ${result.totalProcessed} notifiche, di cui ${result.deleteMarkersFound} con delete marker.`,
  );
}

/**
 * Passo `retrieve-attachments`: recupera le chiavi di allegati e AAR e le divide fra ripristino Glacier e validazione PDF.
 *
 * @param script - Istanza GOScript per logging e client AWS
 * @param inputLines - Righe di input del passo
 * @param reporter - Raccoglitore delle metriche dell'esecuzione
 * @param outputDir - Cartella di output dell'esecuzione
 * @returns Chiavi estratte e classificate
 */
async function runRetrieveAttachmentsStep(
  script: GOScript,
  inputLines: string[],
  reporter: PaperRequestReporter,
  outputDir: string,
): Promise<RetrieveAttachmentsResult> {
  script.logger.section('Step: Retrieve Attachments key & AARs key from IUN');
  if (inputLines.length === 0) {
    script.logger.warning('Nessuna notifica rimasta da verificare.');
    return {
      totalIuns: 0,
      attachmentsExtractedCount: 0,
      aarsExtractedCount: 0,
      errorsCount: 0,
      glacierEligibleAarKeys: [],
      validPdfAttachmentKeys: [],
      skippedAttachmentsDeleteMarkerCount: 0,
      skippedAarActiveTierCount: 0,
    };
  }
  const result = await retrieveAttachmentsFromIun(script, inputLines, outputDir);
  reporter.recordRetrieveAttachments(result);
  script.logger.info(
    `Risultato Retrieve Attachments: ${result.attachmentsExtractedCount} allegati e ${result.aarsExtractedCount} AAR estratti da ${result.totalIuns} IUN.`,
  );
  return result;
}

/**
 * Passo `retrieve-glacier`: avvia il ripristino da Glacier degli AAR di notifiche più vecchie di un anno.
 *
 * @param script - Istanza GOScript per logging e client AWS
 * @param inputLines - Righe di input del passo
 * @param reporter - Raccoglitore delle metriche dell'esecuzione
 * @param outputDir - Cartella di output dell'esecuzione
 */
async function runRetrieveGlacierStep(
  script: GOScript,
  inputLines: string[],
  reporter: PaperRequestReporter,
  outputDir: string,
): Promise<void> {
  script.logger.section('Step: Retrieve Glacier S3');
  const result = await retrieveGlacierS3(script, inputLines, outputDir);
  reporter.recordGlacierRestore(result);
  if (result.skippedByUser) {
    script.logger.info("Restore da Glacier saltato su scelta dell'utente. Proseguimento al passaggio successivo.");
  } else {
    script.logger.info(
      `Risultato Restore Glacier: ${result.restoredCount} avviati, ${result.alreadyInProgressCount} in corso, ${result.alreadyAvailableCount} già disponibili, ${result.errorsCount} errori su ${result.totalItems} totali.`,
    );
  }
}

/**
 * Passo `validate-pdf`: controlla i magic bytes dei PDF su S3.
 *
 * @param script - Istanza GOScript per logging e client AWS
 * @param inputLines - Righe di input del passo
 * @param reporter - Raccoglitore delle metriche dell'esecuzione
 * @param outputDir - Cartella di output dell'esecuzione
 */
async function runValidatePdfStep(
  script: GOScript,
  inputLines: string[],
  reporter: PaperRequestReporter,
  outputDir: string,
): Promise<void> {
  script.logger.section('Step: Validate S3 PDFs (Magic Bytes)');
  const result = await validateS3Pdfs(script, inputLines, outputDir);
  reporter.recordPdfValidation(result);
  script.logger.info(
    `Risultato Validazione PDF: ${result.validPdfCount}/${result.totalChecked} validi, ${result.invalidPdfCount} non validi, ${result.errorCount} errori.`,
  );
}

/**
 * Passo `fetch-timelines`: scarica le timeline e scarta le notifiche annullate, visualizzate o perfezionate.
 *
 * @param script - Istanza GOScript per logging e client AWS
 * @param inputLines - Righe di input del passo
 * @param reporter - Raccoglitore delle metriche dell'esecuzione
 * @param outputDir - Cartella di output dell'esecuzione
 * @returns IUN delle notifiche mantenute
 */
async function runFetchTimelinesStep(
  script: GOScript,
  inputLines: string[],
  reporter: PaperRequestReporter,
  outputDir: string,
): Promise<string[]> {
  script.logger.section('Step: Check notification status (REFINEMENT, VIEWED, CANCELLED)');
  if (inputLines.length === 0) {
    script.logger.warning(
      'Nessun file di input fornito (--inputFile / -f) o il file è vuoto. Fornire un file con gli IUN per scaricare le timeline.',
    );
    return [];
  }
  const result = await fetchTimelines(script, reporter, outputDir, inputLines);
  reporter.recordFetchTimelines(result);
  script.logger.info(
    `Risultato Fetch Timelines: ${result.timelinesFetchedCount}/${result.totalIuns} timeline scaricate, ${result.emptyTimelinesCount} vuote, ${result.errorsCount} errori.`,
  );
  return [...result.filteredIuns];
}

/**
 * Passo `verify-pcretry`: individua su pn-EcRichiesteMetadati i PCRETRY da risottomettere.
 *
 * @param script - Istanza GOScript per logging e client AWS
 * @param inputLines - Righe di input del passo
 * @param reporter - Raccoglitore delle metriche dell'esecuzione
 * @param outputDir - Cartella di output dell'esecuzione
 */
async function runVerifyPcRetryStep(
  script: GOScript,
  inputLines: string[],
  reporter: PaperRequestReporter,
  outputDir: string,
): Promise<void> {
  script.logger.section('Step: Verify PCRETRY on pn-EcRichiesteMetadati (Confinfo)');
  if (inputLines.length === 0) {
    script.logger.warning('Nessun requestId disponibile per la verifica PCRETRY. Step saltato.');
    return;
  }
  const result = await verifyPcRetry(script, inputLines, outputDir);
  reporter.recordVerifyPcRetry(result);
  script.logger.info(
    `Risultato Verifica PCRETRY: ${result.toResubmitCount} da risottomettere, ${result.discardedCount} scartati (senza errori), ${result.errorsCount} errori su ${result.totalChecked} verificati.`,
  );
}

/**
 * Esegue i passi previsti dalla modalità: un solo passo, oppure in `all` tutta la pipeline,
 * in cui ogni passo lavora solo sugli elementi rimasti dal precedente.
 *
 * @param script - Istanza GOScript per logging e client AWS
 * @param config - Configurazione dello script
 * @param inputLines - Righe del file di input
 * @param reporter - Raccoglitore delle metriche dell'esecuzione
 * @param outputDir - Cartella di output dell'esecuzione
 */
export async function executeStepByMode(
  script: GOScript,
  config: SendPaperRequestErrorCheckConfig,
  inputLines: string[],
  reporter: PaperRequestReporter,
  outputDir: string,
): Promise<void> {
  const isAll = config.mode === 'all';
  let currentLines = inputLines;
  let pendingRequestIdsForPcRetry = inputLines;

  if (config.mode === 'check-feedback' || isAll) {
    const feedbackResult = await runCheckFeedbackStep(script, currentLines, reporter, outputDir);
    if (isAll) {
      currentLines = [...feedbackResult.notFoundRequestIds];
      pendingRequestIdsForPcRetry = [...feedbackResult.notFoundRequestIds];
      if (currentLines.length === 0) {
        script.logger.info(
          'Tutti i requestId presentano un feedback in pn-Timelines (salvati in found.json). Nessun requestId non trovato da verificare per i passaggi successivi.',
        );
        return;
      }
      script.logger.info(
        `I passaggi successivi procedono con i soli ${currentLines.length} requestId non trovati (salvati in not_found.txt).`,
      );
    }
  }

  if (config.mode === 'fetch-timelines' || isAll) {
    currentLines = await runFetchTimelinesStep(script, currentLines, reporter, outputDir);
    if (isAll) {
      const survivedIunSet = new Set(currentLines);
      pendingRequestIdsForPcRetry = pendingRequestIdsForPcRetry.filter((rid) => survivedIunSet.has(extractIun(rid)));
    }
  }

  let retrieveResult: RetrieveAttachmentsResult | undefined;
  if (config.mode === 'retrieve-attachments' || isAll) {
    retrieveResult = await runRetrieveAttachmentsStep(script, currentLines, reporter, outputDir);
  }

  if (config.mode === 'get-attachments' || isAll) {
    await runGetAttachmentsStep(script, currentLines, reporter, outputDir);
  }

  if (config.mode === 'retrieve-glacier' || isAll) {
    if (isAll) {
      const glacierLines = retrieveResult?.glacierEligibleAarKeys ? [...retrieveResult.glacierEligibleAarKeys] : [];
      if (glacierLines.length === 0) {
        script.logger.info(
          'Nessun file AAR con notifica più vecchia di 1 anno per il ripristino da Glacier. Step saltato.',
        );
      } else {
        await runRetrieveGlacierStep(script, glacierLines, reporter, outputDir);
      }
    } else {
      await runRetrieveGlacierStep(script, currentLines, reporter, outputDir);
    }
  }

  if (config.mode === 'validate-pdf' || isAll) {
    if (isAll) {
      const pdfLines = retrieveResult?.validPdfAttachmentKeys ? [...retrieveResult.validPdfAttachmentKeys] : [];
      if (pdfLines.length === 0) {
        script.logger.info(
          'Nessun allegato idoneo per la validazione PDF (notifiche con delete marker/annullate o nessun allegato). Step saltato.',
        );
      } else {
        await runValidatePdfStep(script, pdfLines, reporter, outputDir);
      }
    } else {
      await runValidatePdfStep(script, currentLines, reporter, outputDir);
    }
  }

  if (config.mode === 'verify-pcretry' || isAll) {
    const pcRetryLines = isAll ? pendingRequestIdsForPcRetry : currentLines;
    await runVerifyPcRetryStep(script, pcRetryLines, reporter, outputDir);
  }
}
