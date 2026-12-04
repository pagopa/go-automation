import type { GOScript } from '@go-automation/go-script';
import { formatDuration } from '@pagopa/go-common/dates';
import type { OccurrenceAnalysis } from '../../types/OccurrenceAnalysis.js';
import type { OccurrenceQueryResult } from '../../types/PatternTypes.js';
import { windowsDurationMs } from '../occurrence-windows.js';

// Wide enough for a window with two whole-second UTC bounds, which the default width of 50 would cut.
const TABLE_MAX_COLUMN_WIDTH = 60;

/**
 * Lists the occurrences with their transition time, the windows read and the analyzed duration.
 * @param results - Results of each occurrence, in analysis order
 * @returns One entry per occurrence, in the same order
 */
export function buildOccurrenceAnalyses(
  results: ReadonlyArray<OccurrenceQueryResult>,
): ReadonlyArray<OccurrenceAnalysis> {
  return results.map(({ occurrence }) => ({
    timestamp: occurrence.timestamp.toISOString(),
    windows: occurrence.queryWindows.map(({ start, end }) => ({ start: start.toISOString(), end: end.toISOString() })),
    durationSeconds: windowsDurationMs(occurrence.queryWindows) / 1000,
  }));
}

/**
 * Total analyzed duration of the occurrences; time shared by two occurrences counts for each.
 * @param occurrences - Occurrences of one alarm and profile
 * @returns Sum of the durations, in seconds
 */
export function totalDurationSeconds(occurrences: ReadonlyArray<OccurrenceAnalysis>): number {
  return occurrences.reduce((total, { durationSeconds }) => total + durationSeconds, 0);
}

/**
 * Prints the occurrences table, one row per window, after the three reports of an alarm and profile.
 * @param script - Script providing the logger
 * @param occurrences - Occurrences of the alarm and profile
 */
export function printOccurrences(script: GOScript, occurrences: ReadonlyArray<OccurrenceAnalysis>): void {
  if (occurrences.length === 0) return;
  script.logger.section('Occorrenze');
  const rows = occurrences.flatMap(({ timestamp, windows, durationSeconds }, index) =>
    windows.map(({ start, end }, windowIndex) => ({
      '#': windowIndex === 0 ? String(index + 1) : '',
      'Transizione (UTC)': windowIndex === 0 ? formatUtcSeconds(timestamp) : '',
      'Finestra (UTC)': `${formatUtcSeconds(start)} → ${formatUtcSeconds(end)}`,
      Durata: windowIndex === 0 ? formatDuration(durationSeconds * 1000, 'it') : '',
    })),
  );
  script.logger.simpleTable(rows, { maxColumnWidth: TABLE_MAX_COLUMN_WIDTH });
  script.logger.info(`Durata totale analizzata: ${formatDuration(totalDurationSeconds(occurrences) * 1000, 'it')}`);
  script.logger.newline();
}

function formatUtcSeconds(iso: string): string {
  return iso.slice(0, 19).replace('T', ' ');
}
