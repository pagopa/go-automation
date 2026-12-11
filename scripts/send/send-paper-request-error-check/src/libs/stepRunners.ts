/**
 * Send Paper Request Error Check - Step Runners
 */

import { extractIun } from '@go-automation/go-send';

import type { CheckFeedbackResult, RetrieveAttachmentsResult } from '../types/index.js';
import type { PaperRequestRunContext } from '../types/PaperRequestRunContext.js';
import { checkFeedbackFromRequestIds } from './checkFeedback.js';
import { getNotificationAttachments } from './getNotificationAttachments.js';
import { retrieveAttachmentsFromIun } from './retrieveAttachmentsFromIun.js';
import { retrieveGlacierS3 } from './retrieveGlacierS3.js';
import { validateS3Pdfs } from './s3PdfValidator.js';
import { fetchTimelines } from './fetchTimelines.js';
import { verifyPcRetry } from './verifyPcRetry.js';

/**
 * Passo `check-feedback`: cerca in pn-Timelines il feedback analogico di ogni requestId.
 *
 * @param ctx - Contesto dell'esecuzione
 * @param inputLines - Righe di input del passo
 * @returns Esito della verifica dei feedback
 */
async function runCheckFeedbackStep(ctx: PaperRequestRunContext, inputLines: string[]): Promise<CheckFeedbackResult> {
  ctx.script.logger.section('Step: Check Analog Feedback');
  if (inputLines.length === 0) {
    ctx.script.logger.warning(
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
  const result = await checkFeedbackFromRequestIds(ctx, inputLines);
  ctx.reporter.recordCheckFeedback(result);
  const failedMsg = result.failedCount > 0 ? `, ${result.failedCount} falliti` : '';
  ctx.script.logger.info(
    `Verifica feedback completata: ${result.foundCount}/${result.totalChecked} con feedback, ${result.notFoundCount} senza feedback${failedMsg}.`,
  );
  return result;
}

/**
 * Passo `get-attachments`: verifica su S3 e su pn-SsDocumenti gli allegati delle notifiche.
 *
 * @param ctx - Contesto dell'esecuzione
 * @param inputLines - Righe di input del passo
 */
async function runGetAttachmentsStep(ctx: PaperRequestRunContext, inputLines: string[]): Promise<void> {
  ctx.script.logger.section('Step: Check Notification Attachments');
  if (inputLines.length === 0) {
    ctx.script.logger.warning('Nessun attachment da scaricare.');
    return;
  }
  const result = await getNotificationAttachments(ctx, inputLines);
  ctx.reporter.recordGetNotificationAttachments(result);
  ctx.script.logger.info(
    `Risultato Get Attachments: ${result.attachmentsFound} allegati trovati in ${result.totalProcessed} notifiche, di cui ${result.deleteMarkersFound} con delete marker.`,
  );
}

/**
 * Passo `retrieve-attachments`: recupera le chiavi di allegati e AAR e le divide fra ripristino Glacier e validazione PDF.
 *
 * @param ctx - Contesto dell'esecuzione
 * @param inputLines - Righe di input del passo
 * @returns Chiavi estratte e classificate
 */
async function runRetrieveAttachmentsStep(
  ctx: PaperRequestRunContext,
  inputLines: string[],
): Promise<RetrieveAttachmentsResult> {
  ctx.script.logger.section('Step: Retrieve Attachments key & AARs key from IUN');
  if (inputLines.length === 0) {
    ctx.script.logger.warning('Nessuna notifica rimasta da verificare.');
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
  const result = await retrieveAttachmentsFromIun(ctx, inputLines);
  ctx.reporter.recordRetrieveAttachments(result);
  ctx.script.logger.info(
    `Risultato Retrieve Attachments: ${result.attachmentsExtractedCount} allegati e ${result.aarsExtractedCount} AAR estratti da ${result.totalIuns} IUN.`,
  );
  return result;
}

/**
 * Passo `retrieve-glacier`: avvia il ripristino da Glacier degli AAR di notifiche più vecchie di un anno.
 *
 * @param ctx - Contesto dell'esecuzione
 * @param inputLines - Righe di input del passo
 */
async function runRetrieveGlacierStep(ctx: PaperRequestRunContext, inputLines: string[]): Promise<void> {
  ctx.script.logger.section('Step: Retrieve Glacier S3');
  const result = await retrieveGlacierS3(ctx, inputLines);
  ctx.reporter.recordGlacierRestore(result);
  if (result.skippedByUser) {
    ctx.script.logger.info("Restore da Glacier saltato su scelta dell'utente. Proseguimento al passaggio successivo.");
  } else {
    ctx.script.logger.info(
      `Risultato Restore Glacier: ${result.restoredCount} avviati, ${result.alreadyInProgressCount} in corso, ${result.alreadyAvailableCount} già disponibili, ${result.errorsCount} errori su ${result.totalItems} totali.`,
    );
  }
}

/**
 * Passo `validate-pdf`: controlla i magic bytes dei PDF su S3.
 *
 * @param ctx - Contesto dell'esecuzione
 * @param inputLines - Righe di input del passo
 */
async function runValidatePdfStep(ctx: PaperRequestRunContext, inputLines: string[]): Promise<void> {
  ctx.script.logger.section('Step: Validate S3 PDFs (Magic Bytes)');
  const result = await validateS3Pdfs(ctx, inputLines);
  ctx.reporter.recordPdfValidation(result);
  ctx.script.logger.info(
    `Risultato Validazione PDF: ${result.validPdfCount}/${result.totalChecked} validi, ${result.invalidPdfCount} non validi, ${result.errorCount} errori.`,
  );
}

/**
 * Passo `fetch-timelines`: scarica le timeline e scarta le notifiche annullate, visualizzate o perfezionate.
 *
 * @param ctx - Contesto dell'esecuzione
 * @param inputLines - Righe di input del passo
 * @returns IUN delle notifiche mantenute
 */
async function runFetchTimelinesStep(ctx: PaperRequestRunContext, inputLines: string[]): Promise<string[]> {
  ctx.script.logger.section('Step: Check notification status (REFINEMENT, VIEWED, CANCELLED)');
  if (inputLines.length === 0) {
    ctx.script.logger.warning(
      'Nessun file di input fornito (--inputFile / -f) o il file è vuoto. Fornire un file con gli IUN per scaricare le timeline.',
    );
    return [];
  }
  const result = await fetchTimelines(ctx, inputLines);
  ctx.reporter.recordFetchTimelines(result);
  ctx.script.logger.info(
    `Risultato Fetch Timelines: ${result.timelinesFetchedCount}/${result.totalIuns} timeline scaricate, ${result.emptyTimelinesCount} vuote, ${result.errorsCount} errori.`,
  );
  return [...result.filteredIuns];
}

/**
 * Passo `verify-pcretry`: individua su pn-EcRichiesteMetadati i PCRETRY da risottomettere.
 *
 * @param ctx - Contesto dell'esecuzione
 * @param inputLines - Righe di input del passo
 */
async function runVerifyPcRetryStep(ctx: PaperRequestRunContext, inputLines: string[]): Promise<void> {
  ctx.script.logger.section('Step: Verify PCRETRY on pn-EcRichiesteMetadati (Confinfo)');
  if (inputLines.length === 0) {
    ctx.script.logger.warning('Nessun requestId disponibile per la verifica PCRETRY. Step saltato.');
    return;
  }
  const result = await verifyPcRetry(ctx, inputLines);
  ctx.reporter.recordVerifyPcRetry(result);
  ctx.script.logger.info(
    `Risultato Verifica PCRETRY: ${result.toResubmitCount} da risottomettere, ${result.discardedCount} scartati (senza errori), ${result.errorsCount} errori su ${result.totalChecked} verificati.`,
  );
}

/**
 * Esegue i passi previsti dalla modalità: un solo passo, oppure in `all` tutta la pipeline,
 * in cui ogni passo lavora solo sugli elementi rimasti dal precedente.
 *
 * @param ctx - Contesto dell'esecuzione
 * @param inputLines - Righe del file di input
 */
export async function executeStepByMode(ctx: PaperRequestRunContext, inputLines: string[]): Promise<void> {
  const { script, config } = ctx;
  const isAll = config.mode === 'all';
  let currentLines = inputLines;
  let pendingRequestIdsForPcRetry = inputLines;

  if (config.mode === 'check-feedback' || isAll) {
    const feedbackResult = await runCheckFeedbackStep(ctx, currentLines);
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
    currentLines = await runFetchTimelinesStep(ctx, currentLines);
    if (isAll) {
      const survivedIunSet = new Set(currentLines);
      pendingRequestIdsForPcRetry = pendingRequestIdsForPcRetry.filter((rid) => survivedIunSet.has(extractIun(rid)));
    }
  }

  let retrieveResult: RetrieveAttachmentsResult | undefined;
  if (config.mode === 'retrieve-attachments' || isAll) {
    retrieveResult = await runRetrieveAttachmentsStep(ctx, currentLines);
  }

  if (config.mode === 'get-attachments' || isAll) {
    await runGetAttachmentsStep(ctx, currentLines);
  }

  if (config.mode === 'retrieve-glacier' || isAll) {
    if (isAll) {
      const glacierLines = retrieveResult?.glacierEligibleAarKeys ? [...retrieveResult.glacierEligibleAarKeys] : [];
      if (glacierLines.length === 0) {
        script.logger.info(
          'Nessun file AAR con notifica più vecchia di 1 anno per il ripristino da Glacier. Step saltato.',
        );
      } else {
        await runRetrieveGlacierStep(ctx, glacierLines);
      }
    } else {
      await runRetrieveGlacierStep(ctx, currentLines);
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
        await runValidatePdfStep(ctx, pdfLines);
      }
    } else {
      await runValidatePdfStep(ctx, currentLines);
    }
  }

  if (config.mode === 'verify-pcretry' || isAll) {
    const pcRetryLines = isAll ? pendingRequestIdsForPcRetry : currentLines;
    await runVerifyPcRetryStep(ctx, pcRetryLines);
  }
}
