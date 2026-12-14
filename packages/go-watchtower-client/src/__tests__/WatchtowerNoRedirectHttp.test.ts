import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';

import { GOHttpClientError } from '@pagopa/go-common/http';

import { WatchtowerClient } from '../WatchtowerClient.js';
import { WatchtowerNoRedirectHttp } from '../WatchtowerNoRedirectHttp.js';
import { requestUrl, serviceLoginResponse, WATCHTOWER_BASE_URL } from './watchtowerTestDoubles.js';

afterEach(() => mock.restoreAll());

describe('WatchtowerNoRedirectHttp', () => {
  it('sends every request of the client, login included, with redirect: error', async () => {
    const redirects: unknown[] = [];
    mock.method(globalThis, 'fetch', async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
      redirects.push(init?.redirect);
      if (requestUrl(input).endsWith('/auth/service/login')) return await Promise.resolve(serviceLoginResponse());
      return await Promise.resolve(Response.json([]));
    });
    const client = new WatchtowerClient({
      baseUrl: `${WATCHTOWER_BASE_URL}/api`,
      credentials: { kind: 'SERVICE', serviceId: 'svc', password: 'secret' },
      rejectRedirects: true,
    });

    assert.deepStrictEqual(await client.listProducts(), []);
    assert.deepStrictEqual(redirects, ['error', 'error']);
  });

  it('reports a failed request as GOHttpClientError with status and parsed body', async () => {
    mock.method(
      globalThis,
      'fetch',
      async (): Promise<Response> => await Promise.resolve(Response.json({ error: 'nope' }, { status: 401 })),
    );
    const http = new WatchtowerNoRedirectHttp(WATCHTOWER_BASE_URL, {});

    await assert.rejects(http.get('/api/products'), (error: unknown) => {
      assert.ok(error instanceof GOHttpClientError);
      assert.strictEqual(error.statusCode, 401);
      assert.deepStrictEqual(error.response, { error: 'nope' });
      return true;
    });
  });

  it('turns a refused redirect into a GOHttpClientError without status', async () => {
    mock.method(
      globalThis,
      'fetch',
      async (): Promise<Response> => await Promise.reject(new TypeError('fetch failed: redirect')),
    );
    const http = new WatchtowerNoRedirectHttp(WATCHTOWER_BASE_URL, {});

    await assert.rejects(http.post('/auth/login', { email: 'a' }), (error: unknown) => {
      assert.ok(error instanceof GOHttpClientError);
      assert.strictEqual(error.statusCode, undefined);
      return true;
    });
  });

  it('refuses a proxy together with rejectRedirects', () => {
    assert.throws(
      () =>
        new WatchtowerClient({
          baseUrl: WATCHTOWER_BASE_URL,
          credentials: { kind: 'CLI_PAT', token: 't' },
          rejectRedirects: true,
          proxyUrl: 'http://proxy.internal:3128',
        }),
      /proxyUrl/,
    );
  });
});
