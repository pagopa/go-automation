import type { WatchtowerClient } from '@go-automation/go-watchtower-client';

import type { WatchtowerSnapshot } from '../types/WatchtowerSnapshot.js';
import type { WatchtowerTarget } from '../types/WatchtowerTarget.js';

const NOTES = 600;

/**
 * Collects what Watchtower knows of one alarm: how many occurrences, the first and the latest, and the analyses linked
 * to the latest ones. The page of events is read in Watchtower's default order, the most recent first.
 *
 * @param client - Authenticated client
 * @param target - The alarm and its product
 * @param events - How many recent events to read (1–20)
 * @returns The snapshot: full data, for the run
 */
export async function watchtowerSnapshot(
  client: Pick<WatchtowerClient, 'getAlarmEventsPage' | 'getAnalysis'>,
  target: WatchtowerTarget,
  events: number,
): Promise<WatchtowerSnapshot> {
  if (!Number.isInteger(events) || events < 1 || events > 20) throw new Error('--events must be 1..20');
  const filter = { alarmId: target.alarmId, productId: target.productId, sortBy: 'firedAt' as const };
  const recent = await client.getAlarmEventsPage({ ...filter, page: 1, pageSize: events });
  const total = recent.pagination.totalItems;
  const earliest = total === 0 ? undefined : await client.getAlarmEventsPage({ ...filter, page: total, pageSize: 1 });
  const analysisIds = [...new Set(recent.data.flatMap((event) => event.analysisId ?? []))];
  const analyses = await Promise.all(analysisIds.map(async (id) => client.getAnalysis(target.productId, id)));
  const first = earliest?.data[0];
  return { target, total, ...(first === undefined ? {} : { first }), latest: recent.data, analyses };
}

/**
 * The part of a snapshot printed on stdout: counts, first and last occurrence, and each analysis reduced to type,
 * status, final actions and an excerpt of its notes.
 *
 * @param snapshot - The snapshot
 * @returns The summary
 */
export function snapshotSummary(snapshot: WatchtowerSnapshot): Record<string, unknown> {
  return {
    product: snapshot.target.productName,
    alarm: snapshot.target.alarmName,
    occurrences: snapshot.total,
    first: snapshot.first?.firedAt,
    latest: snapshot.latest.map((event) => ({
      id: event.id,
      firedAt: event.firedAt,
      env: event.environment.name,
      ...(event.analysisId === null ? {} : { analysis: event.analysisId }),
    })),
    analyses: snapshot.analyses.map((analysis) => ({
      id: analysis.id,
      type: analysis.analysisType,
      finalActions: analysis.finalActions.map((action) => action.name),
      notes: (analysis.conclusionNotes ?? '').slice(0, NOTES),
      ...(analysis.errorDetails === null ? {} : { errorDetails: analysis.errorDetails.slice(0, NOTES) }),
    })),
  };
}
