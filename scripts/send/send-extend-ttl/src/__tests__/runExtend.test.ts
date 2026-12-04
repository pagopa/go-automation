/**
 * Test del cancello davanti alle scritture.
 *
 * La conferma viene chiesta **anche** sotto `--dry-run`, con un testo diverso,
 * e nomina il profilo: questo e' l'unico script del gruppo il cui lavoro vero
 * sta in produzione, quindi "su quale account sto scrivendo" non e' una cosa
 * da ricostruire dallo scrollback.
 */

import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';

import { runExtend } from '../libs/runExtend.js';
import { main } from '../main.js';
import type { ShipmentTtl, TtlStatus } from '../types/index.js';

import { WINDOW, fakeScript, makeConfig, makeRow, makeShape } from './fixtures.js';

/** Un esito di check. */
function outcome(status: TtlStatus): ShipmentTtl {
  return {
    requestId: 'REQ_1',
    status,
    earliestTtl: 1_000_000,
    daysRemaining: 10,
    rows: [makeRow('AR_ADDRESS', 1_000_000), makeRow('RECEIVER_ADDRESS', 1_000_000)],
    detail: '',
  };
}

describe('runExtend with nothing in the window', () => {
  it('says so and never asks', async () => {
    const { script, questions, logs } = fakeScript(undefined, { confirm: true });

    const written = await runExtend(script, makeConfig({ extend: true }), makeShape(), WINDOW, [outcome('not-due')]);

    assert.deepEqual([...(written ?? [])], []);
    assert.deepEqual(questions, []);
    assert.ok(logs.lines.some((line) => line.includes('Nothing to extend')));
  });
});

describe('runExtend confirmation', () => {
  it('writes nothing when the operator says no', async () => {
    const { script, questions } = fakeScript(undefined, { confirm: false });

    const written = await runExtend(script, makeConfig({ extend: true }), makeShape(), WINDOW, [outcome('to-extend')]);

    assert.equal(written, undefined);
    assert.equal(questions.length, 1);
  });

  it('treats a cancelled prompt as a refusal, not as a yes', async () => {
    const { script } = fakeScript(undefined, { confirm: undefined });

    assert.equal(
      await runExtend(script, makeConfig({ extend: true }), makeShape(), WINDOW, [outcome('to-extend')]),
      undefined,
    );
  });

  it('names the table, the row count and the profile being written to', async () => {
    const { script, questions } = fakeScript(undefined, { confirm: false });

    await runExtend(script, makeConfig({ extend: true, awsProfiles: ['send-core-prod'] }), makeShape(), WINDOW, [
      outcome('to-extend'),
    ]);

    assert.match(questions[0] ?? '', /^WRITE 2 row\(s\) of pn-PaperAddress on send-core-prod, adding 365 day\(s\)/);
  });

  it('does not ask when --yes was given', async () => {
    const { script, questions } = fakeScript(undefined, { confirm: false });

    await runExtend(script, makeConfig({ extend: true, dryRun: true, yes: true }), makeShape(), WINDOW, [
      outcome('to-extend'),
    ]);

    assert.deepEqual(questions, []);
  });
});

describe('runExtend under --dry-run', () => {
  it('asks before withholding the write, with wording that says nothing happens', async () => {
    const { script, questions, logs } = fakeScript(undefined, { confirm: true });

    const written = await runExtend(script, makeConfig({ extend: true, dryRun: true }), makeShape(), WINDOW, [
      outcome('to-extend'),
    ]);

    assert.match(questions[0] ?? '', /^Dry run — nothing will be written/);
    assert.deepEqual([...(written ?? [])], []);
    assert.ok(logs.warnings.some((line) => line.includes('no UpdateItem call was made')));
  });
});

describe('runExtend in a dry run with no terminal', () => {
  it('previews instead of refusing, because a dry run writes nothing', async () => {
    // `prompt.confirm` resolves undefined where there is no TTY — a chain
    // step, CI — and that was read as a refusal, so the preview never ran.
    const { script, logs } = fakeScript(undefined, { confirm: undefined, canPromptUser: false });

    const written = await runExtend(script, makeConfig({ extend: true, dryRun: true }), makeShape(), WINDOW, [
      outcome('to-extend'),
    ]);

    assert.deepEqual([...(written ?? [])], []);
    assert.ok(logs.warnings.some((line) => line.includes('no UpdateItem call was made')));
  });

  it('still refuses a real run with no terminal, where the write is real', async () => {
    const { script } = fakeScript(undefined, { confirm: undefined, canPromptUser: false });

    // A throw, not a quiet refusal: whatever ran this has to see that nothing was written.
    await assert.rejects(
      async () => await runExtend(script, makeConfig({ extend: true }), makeShape(), WINDOW, [outcome('to-extend')]),
      /no terminal/,
    );
  });

  it('asks for a production account to be typed back, even under --yes', async () => {
    const { script, typed } = fakeScript(undefined, { typed: undefined, accountId: '350578575906' });

    const written = await runExtend(script, makeConfig({ extend: true, yes: true }), makeShape(), WINDOW, [
      outcome('to-extend'),
    ]);

    assert.equal(written, undefined, 'leaving the typed prompt writes nothing');
    assert.equal(typed.length, 1);
  });
});

describe('runExtend under --force-unconditional', () => {
  it('warns that a second run would compound, and says so in the question', async () => {
    const { script, questions, logs } = fakeScript(undefined, { confirm: false });

    await runExtend(script, makeConfig({ extend: true, dryRun: true, forceUnconditional: true }), makeShape(), WINDOW, [
      outcome('to-extend'),
    ]);

    assert.match(questions[0] ?? '', /unconditionally/);
    assert.ok(logs.warnings.some((line) => line.includes('is overwritten')));
  });

  it('says nothing about it when the compare-and-set is in place', async () => {
    const { script, questions, logs } = fakeScript(undefined, { confirm: false });

    await runExtend(script, makeConfig({ extend: true, dryRun: true }), makeShape(), WINDOW, [outcome('to-extend')]);

    assert.doesNotMatch(questions[0] ?? '', /unconditionally/);
    assert.ok(!logs.warnings.some((line) => line.includes('is overwritten')));
  });
});

describe('runExtend plan rendering', () => {
  it('shows each row moving from one instant to another', async () => {
    const { script, logs } = fakeScript(undefined, { confirm: false });

    await runExtend(script, makeConfig({ extend: true }), makeShape(), WINDOW, [outcome('to-extend')]);

    assert.ok(logs.lines.some((line) => line.includes('AR_ADDRESS') && line.includes('→')));
    assert.ok(logs.warnings.some((line) => line.includes('2 row(s) across 1 shipment(s)')));
  });
});

/** Il client provider finto che i test di `main` sostituiscono. */
interface ClientProviderStub {
  resolveAccountId: ResolveAccountIdFn;
  dynamoDB?: unknown;
}

/** Risolve l'account del profilo. */
type ResolveAccountIdFn = () => Promise<string>;

/** Restituisce il provider del profilo. */
type ClientProviderFn = () => ClientProviderStub;

describe('main, when the operator declines the write', () => {
  it('exits 1 and sends no UpdateItem', async () => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'send-extend-main-'));
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- percorso costruito dalla mkdtemp di questo test.
    await fs.writeFile(path.join(directory, 'requestIds.txt'), 'REQ_1\n', 'utf8');

    const commands: string[] = [];
    const ttl = String(Math.floor(Date.now() / 1000) + 10 * 86_400);
    const { script, questions } = fakeScript(directory, { confirm: false });
    const config = makeConfig({ extend: true, expiresDays: 58 });
    const clients = script.aws.clients as unknown as { getClientProvider: ClientProviderFn };
    const base = clients.getClientProvider();
    clients.getClientProvider = () => ({
      ...base,
      dynamoDB: {
        send: async (command: { constructor: { name: string } }) => {
          commands.push(command.constructor.name);
          return await Promise.resolve({
            Items: [{ requestId: { S: 'REQ_1' }, addressType: { S: 'AR_ADDRESS' }, ttl: { N: ttl } }],
          });
        },
      },
    });
    Object.assign(script, { getConfiguration: async () => await Promise.resolve(config) });

    const previous = process.exitCode;
    try {
      process.exitCode = undefined;
      await main(script);
      assert.equal(process.exitCode, 1);
    } finally {
      process.exitCode = previous;
      await fs.rm(directory, { recursive: true, force: true });
    }

    assert.equal(questions.length, 1, 'the operator was asked once');
    assert.deepEqual(
      commands.filter((name) => name !== 'QueryCommand'),
      [],
      'only the read happened',
    );
  });
});
