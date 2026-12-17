import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import * as path from 'node:path';

import { ConfluenceClient } from '../../confluence/ConfluenceClient.js';
import { PAGE } from '../../confluence/__tests__/fixturePage.js';
import { openRunbook } from '../openRunbook.js';

const BASE_URL = 'https://confluence.example';

async function openedCode(title: string): Promise<unknown> {
  const root = await realpath(await mkdtemp(path.join(tmpdir(), 'gor2-open-')));
  const page = { id: '42', title, version: { number: 1 }, body: { storage: { value: PAGE } } };
  const confluence = new ConfluenceClient(BASE_URL, 'user', 'token', async () =>
    Promise.resolve(new Response(JSON.stringify(page), { headers: { 'content-type': 'application/json' } })),
  );
  const summary = await openRunbook(
    `${BASE_URL}/wiki/spaces/GO/pages/42/title`,
    { local: false },
    {
      env: { CONFLUENCE_BASE_URL: BASE_URL, GO_RUNBOOKS_DIR: path.join(root, 'no-checkout') },
      now: new Date('2026-12-16T10:00:00Z'),
      runsRoot: path.join(root, 'runs'),
      confluence,
    },
  );
  return summary['code'];
}

describe('openRunbook', () => {
  it('finds the runbook of a page titled with the key, when the alarm names end with the environment', async () => {
    const code = (await openedCode('k8s-interop-be-notifier-errors')) as Readonly<Record<string, unknown>>;
    assert.equal(code['status'], 'registered');
    assert.equal(code['key'], 'k8s-interop-be-notifier-errors');
  });

  it('reports the code as absent when neither an alarm nor a key has the title of the page', async () => {
    assert.deepEqual(await openedCode('k8s-interop-be-unknown-errors'), { status: 'absent' });
  });
});
