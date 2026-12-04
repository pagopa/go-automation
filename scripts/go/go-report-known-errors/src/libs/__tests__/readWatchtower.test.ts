import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { GOHttpClientError, type GOHttpClient } from '@pagopa/go-common/http';

import { readWatchtower } from '../readWatchtower.js';

const KNOWN_ERROR = {
  id: 'ke-1',
  productId: 'p-send',
  code: 'SEND_LAMBDA_PPA_ONE',
  name: 'Uno',
  cause: 'Primo errore',
  archivedAt: null,
  alarmCount: 1,
  runbookCount: 0,
  resolutionCount: 1,
};

/** A Watchtower that answers each path with its rows, a page of two at most when a list has more. */
function fakeClient(routes: Readonly<Record<string, unknown>>, requested: string[] = []): Pick<GOHttpClient, 'get'> {
  return {
    get: async <T>(url: string): Promise<T> => {
      requested.push(url);
      const [pathname = url, query = ''] = url.split('?');
      const answer = routes[pathname];
      if (answer === undefined) return Promise.reject(new GOHttpClientError('HTTP 404: Not Found', 404, { secret: 1 }));
      if (!Array.isArray(answer) || query === '') return Promise.resolve(answer as T);
      const offset = Number(new URLSearchParams(query).get('offset'));
      return Promise.resolve({ items: answer.slice(offset, offset + 2), total: answer.length } as T);
    },
  };
}

describe('readWatchtower', () => {
  it('reads the members of the known errors it compares and has some, and the names of each product', async () => {
    const requested: string[] = [];
    const snapshot = await readWatchtower(
      fakeClient(
        {
          '/api/products': [{ id: 'p-send', slug: 'send' }],
          '/api/alarms': [
            { productId: 'p-send', name: 'a1' },
            { productId: 'p-send', name: 'a2' },
            { productId: 'p-send', name: 'a3' },
            { productId: 'p-other', name: 'orphan' },
            { productId: 'p-send', name: 'archived', archivedAt: '2026-11-01T00:00:00Z' },
          ],
          '/api/runbooks': [{ productId: 'p-send', name: 'pn-paired-Alarm' }],
          '/api/known-errors': [
            KNOWN_ERROR,
            { ...KNOWN_ERROR, id: 'ke-2', code: 'V1-0001' },
            { ...KNOWN_ERROR, id: 'ke-3', code: 'SEND_LAMBDA_PPA_DOC' },
            { ...KNOWN_ERROR, id: 'ke-4', code: 'SEND_LAMBDA_PPA_OLD', archivedAt: '2026-11-01T00:00:00Z' },
          ],
          '/api/known-errors/ke-1/alarms': [{ name: 'a1' }],
          '/api/known-errors/ke-1/resolutions': [{ title: 'Uno', instructions: 'Nessuna azione', position: 0 }],
          '/api/known-errors/ke-3/resolutions': [],
          '/api/known-errors/ke-4/resolutions': [],
        },
        requested,
      ),
      (code) => !code.startsWith('V1-'),
      (code) => code === 'SEND_LAMBDA_PPA_ONE' || code === 'SEND_LAMBDA_PPA_OLD',
    );

    assert.deepEqual(snapshot.knownErrors[0], {
      product: 'SEND',
      code: 'SEND_LAMBDA_PPA_ONE',
      name: 'Uno',
      cause: 'Primo errore',
      archived: false,
      alarmNames: ['a1'],
      runbookNames: [],
      resolutions: [{ title: 'Uno', instructions: 'Nessuna azione', position: 0 }],
    });
    assert.deepEqual([...(snapshot.alarmNames.get('SEND') ?? [])], ['a1', 'a2', 'a3']);
    assert.deepEqual([...(snapshot.runbookNames.get('SEND') ?? [])], ['pn-paired-Alarm']);
    assert.ok(requested.includes('/api/alarms?limit=100&offset=2'));
    assert.ok(!requested.some((url) => url.startsWith('/api/known-errors/ke-1/runbooks')));
    assert.ok(!requested.some((url) => url.startsWith('/api/known-errors/ke-2/')));
    // A code only of the YAML and an archived known error have their resolutions read, not their alarms.
    assert.ok(requested.includes('/api/known-errors/ke-3/resolutions'));
    assert.ok(requested.includes('/api/known-errors/ke-4/resolutions'));
    assert.ok(!requested.some((url) => url.startsWith('/api/known-errors/ke-3/alarms')));
    assert.ok(!requested.some((url) => url.startsWith('/api/known-errors/ke-4/alarms')));
  });

  it('reports a failed call with its path and status, without the body of the answer', async () => {
    await assert.rejects(
      readWatchtower(
        fakeClient({}),
        () => true,
        () => true,
      ),
      (error: unknown) => {
        assert.ok(error instanceof Error);
        assert.match(error.message, /^Watchtower GET \/api\/[a-z-]+: HTTP 404$/u);
        assert.doesNotMatch(error.message, /secret/u);
        return true;
      },
    );
  });

  it('reports a failure without an HTTP status without its message, which could quote the answer', async () => {
    for (const failure of [new Error('token abc'), new GOHttpClientError('HTTP transport error: <html>body')]) {
      const client = { get: async (): Promise<never> => Promise.reject(failure) };
      await assert.rejects(
        readWatchtower(
          client,
          () => true,
          () => true,
        ),
        /: request failed$/u,
      );
    }
  });
});
