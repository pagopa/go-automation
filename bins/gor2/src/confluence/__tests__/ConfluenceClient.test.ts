import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { ConfluenceClient } from '../ConfluenceClient.js';

interface Call {
  readonly url: string;
  readonly init: RequestInit;
}

function fakeFetch(responses: ReadonlyArray<Response>, calls: Call[]): typeof fetch {
  let index = 0;
  return async (input: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: input instanceof Request ? input.url : input.toString(), init: init ?? {} });
    const response = responses[Math.min(index, responses.length - 1)];
    index += 1;
    return response === undefined ? Promise.reject(new Error('no response')) : Promise.resolve(response);
  };
}

describe('ConfluenceClient', () => {
  it('reads a page below /wiki with basic auth, refusing redirects', async () => {
    const calls: Call[] = [];
    const page = { id: '1', title: 'T', version: { number: 3 } };
    const client = new ConfluenceClient(
      'https://example.atlassian.net',
      'user',
      'token',
      fakeFetch([Response.json(page)], calls),
    );
    assert.deepEqual(await client.page('1'), page);
    assert.equal(
      calls[0]?.url,
      'https://example.atlassian.net/wiki/rest/api/content/1?expand=body.storage,body.view,version',
    );
    assert.equal(calls[0]?.init.redirect, 'error');
    assert.equal(
      (calls[0]?.init.headers as Record<string, string>)['Authorization'],
      `Basic ${Buffer.from('user:token').toString('base64')}`,
    );
  });

  it('retries a GET on 503 and reports an error with status and path only', async () => {
    const calls: Call[] = [];
    const retried = new ConfluenceClient(
      'https://example.atlassian.net/wiki/',
      'u',
      't',
      fakeFetch(
        [
          new Response('busy', { status: 503, headers: { 'retry-after': '0' } }),
          Response.json({ accountId: 'a', displayName: 'D' }),
        ],
        calls,
      ),
    );
    assert.equal((await retried.currentUser()).displayName, 'D');
    assert.equal(calls.length, 2);

    const failing = new ConfluenceClient(
      'https://example.atlassian.net',
      'u',
      't',
      fakeFetch([new Response('secret body', { status: 401 })], []),
    );
    await assert.rejects(failing.page('9'), (error: Error) => {
      assert.match(error.message, /HTTP 401: GET \/wiki\/rest\/api\/content\/9/);
      assert.doesNotMatch(error.message, /secret body/);
      return true;
    });
  });

  it('publishes the next version with one PUT, refusing redirects and never retrying', async () => {
    const calls: Call[] = [];
    const client = new ConfluenceClient(
      'https://example.atlassian.net/wiki',
      'user',
      'token',
      fakeFetch([new Response('', { status: 503 })], calls),
    );
    const page = { id: '1', title: 'T', version: { number: 3 } };
    await assert.rejects(client.update(page, '<p>x</p>', 'Line'), /HTTP 503: PUT \/wiki\/rest\/api\/content\/1/);
    assert.equal(calls.length, 1);
    assert.equal(calls[0]?.init.method, 'PUT');
    assert.equal(calls[0]?.init.redirect, 'error');
    assert.deepEqual(JSON.parse(typeof calls[0]?.init.body === 'string' ? calls[0].init.body : ''), {
      id: '1',
      type: 'page',
      title: 'T',
      version: { number: 4, message: 'Line' },
      body: { storage: { representation: 'storage', value: '<p>x</p>' } },
    });
  });

  it('refuses a base URL that is not HTTPS, and a missing configuration', () => {
    assert.throws(() => new ConfluenceClient('http://example.atlassian.net', 'u', 't'), /HTTPS/);
    assert.throws(() => ConfluenceClient.fromEnv({}), /CONFLUENCE_BASE_URL/);
  });
});
