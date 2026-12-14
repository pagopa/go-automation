import path from 'node:path';
import { extractIun, type SENDTimelineElement } from '@go-automation/go-send';
import { getErrorMessage } from '@pagopa/go-common/errors';
import { GOJSONListExporter } from '@pagopa/go-common/exporters';
import { omitUndefined } from '@pagopa/go-common/utils';
import type { FetchTimelinesResult, IunTimelineDocument, TimelineElement } from '../types/index.js';
import type { PaperRequestRunContext } from '../types/PaperRequestRunContext.js';
import { readRecord } from '../utils/get.js';
import { processTimelines } from './verifyNotification.js';

/**
 * Riduce un evento di timeline ai campi salvati in `timelines.json`.
 */
function toTimelineElement({ timelineElementId, category, timestamp, record }: SENDTimelineElement): TimelineElement {
  return { timelineElementId, category, timestamp, ...omitUndefined({ details: readRecord(record, 'details') }) };
}

/**
 * Scarica le timeline da DynamoDB per una lista di IUN e salva il risultato in `timelines.json`.
 *
 * @param ctx - Contesto dell'esecuzione
 * @param iunsInput - Elenco di IUN o righe di file da elaborare
 * @returns Risultati dell'estrazione timeline
 */
export async function fetchTimelines(
  ctx: PaperRequestRunContext,
  iunsInput: ReadonlyArray<string>,
): Promise<FetchTimelinesResult> {
  const logger = ctx.script.logger;

  // Estrazione lista univoca di IUN
  const iunSet = new Set<string>();
  for (const rawLine of iunsInput) {
    const iun = extractIun(rawLine);
    if (iun) iunSet.add(iun);
  }

  const iuns = Array.from(iunSet);

  if (iuns.length === 0) {
    logger.warning('Nessun IUN valido fornito per lo scaricamento delle timeline.');
    return {
      totalIuns: 0,
      timelinesFetchedCount: 0,
      emptyTimelinesCount: 0,
      errorsCount: 0,
      filteredIuns: [],
    };
  }

  logger.info(`Inizio scaricamento timeline da DynamoDB per ${iuns.length} IUN univoci...`);

  const timelinesResult: IunTimelineDocument[] = [];
  let timelinesFetchedCount = 0;
  let emptyTimelinesCount = 0;
  let errorsCount = 0;

  for (let i = 0; i < iuns.length; i++) {
    const iun = iuns[i];
    if (!iun) continue;

    if ((i + 1) % 50 === 0 || i === 0 || i === iuns.length - 1) {
      logger.info(`[${i + 1}/${iuns.length}] Query timeline per IUN: ${iun}`);
    }

    try {
      const { paId, notificationSentAt, timeline } = await ctx.notifications.timeline(iun);

      if (timeline.length === 0) {
        emptyTimelinesCount++;
        timelinesResult.push({ iun, timeline: [] });
        continue;
      }

      timelinesFetchedCount++;
      timelinesResult.push({
        iun,
        ...omitUndefined({ paId: paId ?? undefined, notificationSentAt: notificationSentAt ?? undefined }),
        timeline: timeline.map(toTimelineElement),
      });
    } catch (err: unknown) {
      errorsCount++;
      logger.error(`Errore nel recupero della timeline per IUN ${iun}: ${getErrorMessage(err)}`);
    }
  }

  const filteredTimelines = await processTimelines(ctx, timelinesResult);
  const filteredIuns: string[] = filteredTimelines.map((item) => item.iun);

  // Scrittura del file JSON di output via GOJSONListExporter
  const exporter = new GOJSONListExporter({ outputPath: path.join(ctx.outputDir, 'timelines.json'), jsonl: false });
  await exporter.export(filteredTimelines as unknown as ReadonlyArray<Record<string, unknown>>);

  logger.info(
    `Controllo timeline completato: ${timelinesFetchedCount} trovate (${filteredTimelines.length} mantenute post-filtro 120gg), ${emptyTimelinesCount} vuote, ${errorsCount} errori.`,
  );

  return {
    totalIuns: iuns.length,
    timelinesFetchedCount,
    emptyTimelinesCount,
    errorsCount,
    filteredIuns,
  };
}
