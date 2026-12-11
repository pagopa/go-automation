import path from 'node:path';
import type { GOScript } from '@go-automation/go-script';
import { getErrorMessage } from '@pagopa/go-common/errors';
import { GOJSONListExporter } from '@pagopa/go-common/exporters';
import type { SendPaperRequestErrorCheckConfig } from '../types/index.js';
import { getCoreDynamoDBService } from '../utils/awsClients.js';
import { extractIun, readRecord, readString } from '../utils/get.js';
import { processTimelines } from './verifyNotification.js';
import type { PaperRequestReporter } from './reporter.js';

/** Nome della tabella DynamoDB delle timeline */
const TIMELINES_TABLE_NAME = 'pn-Timelines';

/**
 * Struttura di un elemento di timeline estratto.
 */
interface TimelineElement {
  readonly timelineElementId: string;
  readonly category: string;
  readonly timestamp: string;
  readonly details?: Record<string, unknown> | undefined;
}

/**
 * Struttura del documento timeline per una notifica IUN.
 */
interface IunTimelineDocument {
  readonly iun: string;
  readonly paId?: string | undefined;
  readonly notificationSentAt?: string | undefined;
  readonly timeline: TimelineElement[];
}

/**
 * Scarica le timeline da DynamoDB per una lista di IUN e salva il risultato in `timelines.json`.
 *
 * @param script - Istanza GOScript
 * @param reporter - Raccoglitore delle metriche dell'esecuzione
 * @param outputDir - Cartella di output dell'esecuzione
 * @param iunsInput - Elenco di IUN o righe di file da elaborare
 * @returns Risultati dell'estrazione timeline
 */
export async function fetchTimelines(
  script: GOScript,
  reporter: PaperRequestReporter,
  outputDir: string,
  iunsInput?: ReadonlyArray<string>,
): Promise<{
  totalIuns: number;
  timelinesFetchedCount: number;
  emptyTimelinesCount: number;
  errorsCount: number;
  filteredIuns: string[];
}> {
  const config = await script.getConfiguration<SendPaperRequestErrorCheckConfig>();
  const dynamoDbService = getCoreDynamoDBService(script, config);
  const logger = script.logger;

  // Estrazione lista univoca di IUN
  const iunSet = new Set<string>();
  if (iunsInput) {
    for (const rawLine of iunsInput) {
      const iun = extractIun(rawLine);
      if (iun) iunSet.add(iun);
    }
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
      const items = await dynamoDbService.query(TIMELINES_TABLE_NAME, 'iun = :val', {
        ':val': { S: iun },
      });

      if (items.length === 0) {
        emptyTimelinesCount++;
        timelinesResult.push({ iun, timeline: [] });
        continue;
      }

      timelinesFetchedCount++;
      const firstItem = items[0];
      if (!firstItem) continue;

      const paId = readString(firstItem, 'paId');

      let notificationSentAt: string | undefined;
      const timelineElements: TimelineElement[] = [];

      for (const itemObj of items) {
        notificationSentAt ??= readString(itemObj, 'notificationSentAt');

        const timelineElementId = readString(itemObj, 'timelineElementId') ?? '';
        const category = readString(itemObj, 'category') ?? '';
        const timestamp = readString(itemObj, 'timestamp') ?? '';
        const details = readRecord(itemObj, 'details');

        if (timelineElementId) {
          timelineElements.push({
            timelineElementId,
            category,
            timestamp,
            details,
          });
        }
      }

      // Ordina gli eventi di timeline per timestamp crescente
      timelineElements.sort((a, b) => a.timestamp.localeCompare(b.timestamp));

      timelinesResult.push({
        iun,
        paId,
        notificationSentAt,
        timeline: timelineElements,
      });
    } catch (err: unknown) {
      errorsCount++;
      logger.error(`Errore nel recupero della timeline per IUN ${iun}: ${getErrorMessage(err)}`);
    }
  }

  const dateTreshold = new Date();
  dateTreshold.setDate(dateTreshold.getDate() - 120);
  const tresholdIsoDate = dateTreshold.toISOString().substring(0, 10);

  const filteredTimelines = await processTimelines(timelinesResult, tresholdIsoDate, script, reporter, outputDir);
  const filteredIuns: string[] = filteredTimelines.map((item) => item.iun);

  // Scrittura del file JSON di output via GOJSONListExporter
  const exporter = new GOJSONListExporter({ outputPath: path.join(outputDir, 'timelines.json'), jsonl: false });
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
