import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import * as path from 'node:path';

import { RUN_MANIFEST, RunStore } from '../RunStore.js';

describe('RunStore', () => {
  it('creates owner-only runs and resolves the latest one', async () => {
    const store = new RunStore(await mkdtemp(path.join(tmpdir(), 'gor2-runs-')));
    const first = await store.create('alarm/one', new Date('2026-01-01T00:00:00Z'));
    const second = await store.create('alarm/one', new Date('2026-01-02T00:00:00Z'));
    assert.equal(first.runId, 'alarm_one/2026-01-01T00-00-00-000Z');
    assert.equal((await stat(first.dir)).mode & 0o777, 0o700);
    await RunStore.writeJson(first.dir, RUN_MANIFEST, { runId: first.runId });
    await RunStore.writeJson(second.dir, RUN_MANIFEST, { runId: second.runId });
    assert.equal(await store.resolve(), await store.resolve(second.runId));
    assert.equal((await RunStore.manifest(await store.resolve(first.runId))).runId, first.runId);
  });

  it('keeps every path inside the run', async () => {
    const store = new RunStore(await mkdtemp(path.join(tmpdir(), 'gor2-runs-')));
    const { runId, dir } = await store.create('k', new Date('2026-01-01T00:00:00Z'));
    await RunStore.writeText(dir, 'a.txt', 'x');
    assert.equal(await RunStore.readText(await store.resolve(runId), 'a.txt'), 'x');
    assert.throws(() => RunStore.fileIn(dir, '../../outside.txt'), /leaves/);
    await assert.rejects(store.resolve('../../etc'), /Unknown run|leaves/);
  });
});
