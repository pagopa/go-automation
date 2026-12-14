import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import type { WatchtowerClient } from '@go-automation/go-watchtower-client';

import { snapshotSummary, watchtowerSnapshot } from '../watchtowerSnapshot.js';

const TARGET = { productId: 'p1', productName: 'SEND', alarmId: 'a1', alarmName: 'alarm-main' };

function event(id: string, firedAt: string, analysisId: string | null): Record<string, unknown> {
  return {
    id,
    firedAt,
    analysisId,
    environment: { id: 'e1', name: 'prod' },
    awsAccountId: '000000000000',
    awsRegion: 'eu-south-1',
  };
}

interface PageQuery {
  readonly page: number;
  readonly pageSize: number;
}

interface SummaryView {
  readonly first: string;
  readonly analyses: ReadonlyArray<{ readonly notes: string }>;
}

describe('watchtowerSnapshot', () => {
  it('reads the latest page, the first event from the last page, and the linked analyses once', async () => {
    const pages: PageQuery[] = [];
    const client = {
      getAlarmEventsPage: async (query: PageQuery) => {
        pages.push(query);
        await Promise.resolve();
        return query.page === 1
          ? { data: [event('e3', '2026-01-03', 'x'), event('e2', '2026-01-02', 'x')], pagination: { totalItems: 3 } }
          : { data: [event('e1', '2026-01-01', null)], pagination: { totalItems: 3 } };
      },
      getAnalysis: async (_productId: string, id: string) =>
        Promise.resolve({
          id,
          analysisType: 'ANALYZABLE',
          finalActions: [{ name: 'Nessuna' }],
          conclusionNotes: 'n'.repeat(900),
          errorDetails: null,
        }),
    } as unknown as WatchtowerClient;
    const snapshot = await watchtowerSnapshot(client, TARGET, 2);
    assert.equal(snapshot.total, 3);
    assert.equal(snapshot.first?.id, 'e1');
    assert.deepEqual(
      pages.map((page) => [page.page, page.pageSize]),
      [
        [1, 2],
        [3, 1],
      ],
    );
    assert.equal(snapshot.analyses.length, 1);
    const summary = JSON.parse(JSON.stringify(snapshotSummary(snapshot))) as SummaryView;
    assert.equal(summary.first, '2026-01-01');
    assert.equal((summary.analyses[0]?.notes ?? '').length, 600);
  });

  it('refuses an event count out of range and needs no second page with no events', async () => {
    const client = {
      getAlarmEventsPage: async () => Promise.resolve({ data: [], pagination: { totalItems: 0 } }),
      getAnalysis: async () => Promise.reject(new Error('not called')),
    } as unknown as WatchtowerClient;
    await assert.rejects(watchtowerSnapshot(client, TARGET, 0), /--events/);
    const snapshot = await watchtowerSnapshot(client, TARGET, 3);
    assert.equal(snapshot.total, 0);
    assert.equal(snapshot.first, undefined);
  });
});
