import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import * as path from 'node:path';

import { GoRunbooksCheckout, refMatches } from '../GoRunbooksCheckout.js';

async function file(target: string, content: string): Promise<void> {
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, content);
}

async function checkout(): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), 'gor2-checkout-'));
  await file(path.join(dir, '.git', 'HEAD'), 'ref: refs/heads/feature/x\n');
  await file(
    path.join(dir, '.git', 'config'),
    '[core]\n\tbare = false\n[remote "origin"]\n\turl = git@github.com:pagopa/go-runbooks.git\n',
  );
  await file(
    path.join(dir, 'data', 'runbooks', 'send', 'a.yaml'),
    'metadata:\n  id: a\n  confluence:\n    page_id: "100"\n',
  );
  await file(path.join(dir, 'data', 'runbooks', 'send', 'b.yaml'), 'metadata:\n  id: b\n');
  await file(path.join(dir, 'data', 'runbooks', 'defaults.yaml'), 'users: {}\n');
  return dir;
}

describe('GoRunbooksCheckout', () => {
  it('reads repository and branch from the git files', async () => {
    const identity = await new GoRunbooksCheckout(await checkout()).identity();
    assert.equal(identity.repoSlug, 'pagopa/go-runbooks');
    assert.deepEqual(identity.ref, { branch: 'feature/x' });
  });

  it('follows the .git pointer of a linked worktree to its HEAD and to the shared config', async () => {
    const main = await checkout();
    const worktree = await mkdtemp(path.join(tmpdir(), 'gor2-worktree-'));
    const gitDir = path.join(main, '.git', 'worktrees', 'wt');
    await file(path.join(gitDir, 'HEAD'), '0123456789abcdef0123456789abcdef01234567\n');
    await file(path.join(gitDir, 'commondir'), '../..\n');
    await file(path.join(worktree, '.git'), `gitdir: ${gitDir}\n`);
    const identity = await new GoRunbooksCheckout(worktree).identity();
    assert.equal(identity.repoSlug, 'pagopa/go-runbooks');
    assert.deepEqual(identity.ref, { sha: '0123456789abcdef0123456789abcdef01234567' });
  });

  it('finds the runbooks that claim a page, and says when a file cannot be parsed', async () => {
    const dir = await checkout();
    const subject = new GoRunbooksCheckout(dir);
    assert.deepEqual(await subject.scanPageClaims('100'), { complete: true, claims: ['send/a.yaml'], unreadable: [] });
    await file(path.join(dir, 'data', 'runbooks', 'send', 'broken.yaml'), 'metadata: [unclosed\n');
    const scan = await subject.scanPageClaims('100');
    assert.equal(scan.complete, false);
    assert.deepEqual(scan.unreadable, ['send/broken.yaml']);
  });

  it('refuses a runbook path that leaves data/runbooks', async () => {
    const subject = new GoRunbooksCheckout(await checkout());
    assert.match(await subject.runbookFile('send/a.yaml'), /data\/runbooks\/send\/a\.yaml$/);
    await assert.rejects(subject.runbookFile('../../.git/config'), /leaves/);
  });

  it('matches a branch by name and a commit only against a detached HEAD', () => {
    assert.equal(refMatches('main', { branch: 'main' }), true);
    assert.equal(refMatches('main', { branch: 'develop' }), false);
    assert.equal(refMatches('0123456', { sha: '0123456789abcdef0123456789abcdef01234567' }), true);
    assert.equal(refMatches('main', { sha: '0123456789abcdef0123456789abcdef01234567' }), false);
  });
});
