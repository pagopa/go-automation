import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import * as path from 'node:path';

import { AUTHOR, PAGE } from '../../confluence/__tests__/fixturePage.js';
import { RUN_MANIFEST, RunStore } from '../../run/RunStore.js';
import type { ConfluencePage } from '../../types/ConfluencePage.js';
import type { ConfluencePort } from '../../types/ConfluencePort.js';
import type { ConfluenceUser } from '../../types/ConfluenceUser.js';
import type { PageClaimScan } from '../../types/PageClaimScan.js';
import type { PageClaimsPort } from '../../types/PageClaimsPort.js';
import { diffCommand, patchCommand, publishCommand, romeDate } from '../confluenceCommands.js';

const NOW = new Date('2026-12-09T10:00:00Z');
const FREE: PageClaimScan = { complete: true, claims: [], unreadable: [] };
const VIEW = `<a data-account-id="${AUTHOR.accountId}">Author</a>`;
const PLAN = { plan: 'plan.json', profiles: [] };

async function runWith(claims: PageClaimScan = FREE): Promise<string> {
  const dir = await realpath(await mkdtemp(path.join(tmpdir(), 'gor2-edit-')));
  await RunStore.writeJson(dir, RUN_MANIFEST, { runId: 'r', source: { kind: 'confluence', pageId: '42' } });
  await RunStore.writeJson(dir, 'claims.json', claims);
  await RunStore.writeJson(dir, 'page.json', { id: '42', title: 'Runbook', version: 7 });
  await RunStore.writeJson(dir, 'code.json', { knownErrors: [] });
  await RunStore.writeText(dir, 'page.storage.html', PAGE);
  await RunStore.writeJson(dir, 'plan.json', {
    operations: [{ op: 'replace', node: 'p3', find: 'finale', replace: 'aggiornata' }],
    revision: 'Aggiornata la nota',
  });
  return dir;
}

class FakeConfluence implements ConfluencePort {
  stored: ConfluencePage = { id: '42', title: 'Runbook', version: { number: 7 }, body: { storage: { value: PAGE } } };
  puts = 0;
  loseAnswer = false;

  async page(): Promise<ConfluencePage> {
    return Promise.resolve(this.stored);
  }

  async currentUser(): Promise<ConfluenceUser> {
    return Promise.resolve({ accountId: AUTHOR.accountId, displayName: 'Author' });
  }

  async update(page: ConfluencePage, body: string): Promise<void> {
    this.puts += 1;
    this.stored = {
      ...page,
      version: { number: page.version.number + 1 },
      body: { storage: { value: body }, view: { value: VIEW } },
    };
    if (this.loseAnswer) throw new Error('socket hang up');
    return Promise.resolve();
  }
}

function claims(scan: PageClaimScan = FREE): PageClaimsPort {
  return { scanPageClaims: async () => Promise.resolve(scan) };
}

async function confirmHash(dir: string): Promise<string> {
  return String((await diffCommand(dir, claims())).summary['confirm']);
}

describe('confluenceCommands', () => {
  it('prepares, shows and publishes one revision, then recognizes it', async () => {
    const dir = await runWith();
    const confluence = new FakeConfluence();
    const patched = await patchCommand(dir, PLAN, confluence, NOW);
    assert.equal(patched['changelog'], 'added');
    const { summary, text } = await diffCommand(dir, claims());
    assert.match(text, /- Nota finale\n\+ Nota aggiornata/);
    assert.match(text, /changelog \(added\): Aggiornata la nota/);
    const hash = String(summary['confirm']);

    await assert.rejects(publishCommand(dir, 'wrong', confluence, claims(), NOW), /hash does not match/);
    assert.deepEqual(await publishCommand(dir, hash, confluence, claims(), NOW), {
      ok: true,
      status: 'published',
      version: 8,
    });
    assert.deepEqual(await publishCommand(dir, hash, confluence, claims(), NOW), {
      ok: true,
      status: 'already-published',
      version: 8,
    });
    assert.equal(confluence.puts, 1);
    await assert.rejects(patchCommand(dir, PLAN, confluence, NOW), /already published/);
  });

  it('recognizes a publication whose answer was lost, without a second write', async () => {
    const dir = await runWith();
    const confluence = new FakeConfluence();
    await patchCommand(dir, PLAN, confluence, NOW);
    const hash = await confirmHash(dir);
    confluence.loseAnswer = true;
    await assert.rejects(publishCommand(dir, hash, confluence, claims(), NOW), /socket/);
    confluence.loseAnswer = false;
    assert.equal((await publishCommand(dir, hash, confluence, claims(), NOW))['status'], 'recovered');
    assert.equal(confluence.puts, 1);
  });

  it('stops when the page changed after open', async () => {
    const dir = await runWith();
    const confluence = new FakeConfluence();
    await patchCommand(dir, PLAN, confluence, NOW);
    const hash = await confirmHash(dir);
    confluence.stored = { ...confluence.stored, version: { number: 8 } };
    await assert.rejects(publishCommand(dir, hash, confluence, claims(), NOW), /changed after open/);
    assert.equal(confluence.puts, 0);
  });

  it('never edits a page claimed by go-runbooks, or one whose ownership is unknown', async () => {
    const confluence = new FakeConfluence();
    const claimed = await runWith({ complete: true, claims: ['a.yaml'], unreadable: [] });
    await assert.rejects(patchCommand(claimed, PLAN, confluence, NOW), /managed by a go-runbooks YAML/);
    const dir = await runWith();
    await patchCommand(dir, PLAN, confluence, NOW);
    await assert.rejects(
      diffCommand(dir, claims({ complete: false, claims: [], unreadable: ['x.yaml'] })),
      /not fully scanned/,
    );
    const hash = await confirmHash(dir);
    const twice = claims({ complete: true, claims: ['a.yaml', 'b.yaml'], unreadable: [] });
    await assert.rejects(publishCommand(dir, hash, confluence, twice, NOW), /More than one/);
    assert.equal(confluence.puts, 0);
  });

  it('dates the changelog in Rome', () => {
    assert.equal(romeDate(new Date('2026-12-31T23:30:00Z')), '01/01/2027');
  });
});
