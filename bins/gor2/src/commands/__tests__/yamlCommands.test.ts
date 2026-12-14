import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import * as path from 'node:path';

import { RUN_MANIFEST, RunStore } from '../../run/RunStore.js';
import type { YamlCheckout } from '../../types/YamlCheckout.js';
import { isoDateInRome, yamlChangelogCommand } from '../yamlCommands.js';

const RUNBOOK =
  "blocks:\n  - block: common/changelog\n    vars:\n      changelog:\n        - date: '2026-12-01'\n          author: '{{ mention(\"user_a\") }}'\n          description: 'Prima versione'\n";

function checkout(files: Map<string, string>, alias: string | undefined): YamlCheckout {
  return {
    readRunbook: async (runbookPath: string) =>
      Promise.resolve({ file: runbookPath, text: files.get(runbookPath) ?? '' }),
    writeRunbook: async (runbookPath: string, text: string) => {
      files.set(runbookPath, text);
      return Promise.resolve();
    },
    userAlias: async () => Promise.resolve(alias),
    render: async () => Promise.reject(new Error('not used')),
    validate: async () => Promise.reject(new Error('not used')),
    installedGoRunbookVersion: async () => Promise.resolve(undefined),
  };
}

const confluence = { currentUser: async () => Promise.resolve({ accountId: 'acct-a', displayName: 'A' }) };

async function run(yamlPath?: string): Promise<string> {
  const dir = await realpath(await mkdtemp(path.join(tmpdir(), 'gor2-yaml-')));
  await RunStore.writeJson(dir, RUN_MANIFEST, { runId: 'r', ...(yamlPath === undefined ? {} : { yamlPath }) });
  return dir;
}

describe('yamlCommands', () => {
  it('signs the changelog line with the defaults.yaml alias of the Confluence account', async () => {
    const files = new Map([['send/x.yaml', RUNBOOK]]);
    const now = new Date('2026-12-01T12:00:00Z');
    const result = await yamlChangelogCommand(
      await run('send/x.yaml'),
      'Nuovo caso',
      checkout(files, 'user_a'),
      confluence,
      now,
    );
    assert.equal(result['changelog'], 'merged');
    assert.ok(files.get('send/x.yaml')?.includes("description: 'Prima versione; Nuovo caso'"));
  });

  it('stops without an alias, without a message, or without a YAML runbook', async () => {
    const files = new Map([['send/x.yaml', RUNBOOK]]);
    const now = new Date('2026-12-09T12:00:00Z');
    await assert.rejects(
      yamlChangelogCommand(await run('send/x.yaml'), 'x', checkout(files, undefined), confluence, now),
      /defaults\.yaml/,
    );
    await assert.rejects(
      yamlChangelogCommand(await run('send/x.yaml'), ' ', checkout(files, 'user_a'), confluence, now),
      /--message/,
    );
    await assert.rejects(yamlChangelogCommand(await run(), 'x', checkout(files, 'user_a'), confluence, now), /no YAML/);
    assert.equal(files.get('send/x.yaml'), RUNBOOK);
  });

  it('dates the line in Rome', () => {
    assert.equal(isoDateInRome(new Date('2026-12-31T23:30:00Z')), '2027-01-01');
  });
});
