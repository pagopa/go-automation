/**
 * Test di rendering, export, guardie e codici di uscita.
 *
 * La drift di scadenza non e' un fallimento: e' la risposta che si era
 * chiesta. Fallisce la run il non aver potuto rispondere.
 */

import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';

import { assertCoreProfile } from '../libs/assertInputs.js';
import {
  exportReport,
  hasBlocking,
  hasFailedWrites,
  renderCheck,
  renderSummary,
  renderWrites,
} from '../libs/reportRenderer.js';
import type { ExtendOutcome, ExtendStatus, ShipmentTtl, TtlStatus } from '../types/index.js';

import { fakeScript, makeConfig, makeRow } from './fixtures.js';

/** Un esito di check. */
function outcome(status: TtlStatus, requestId = 'REQ_1'): ShipmentTtl {
  return {
    requestId,
    status,
    earliestTtl: 1_000_000,
    daysRemaining: 10,
    rows: [makeRow('AR_ADDRESS', 1_000_000, requestId)],
    detail: 'detail text',
  };
}

/** Un esito di scrittura. */
function write(status: ExtendStatus): ExtendOutcome {
  return {
    requestId: 'REQ_1',
    addressType: 'AR_ADDRESS',
    status,
    from: 1_000_000,
    to: 2_000_000,
    detail: status === 'extended' ? undefined : 'because',
  };
}

describe('assertCoreProfile', () => {
  it('accepts a profile of the account that owns the table', () => {
    assert.doesNotThrow(() => assertCoreProfile(makeConfig({ awsProfile: 'send-core-test' })));
  });

  it('accepts a production core profile, because this job runs there', () => {
    assert.doesNotThrow(() => assertCoreProfile(makeConfig({ awsProfile: 'send-core-prod' })));
  });

  it('refuses a confinfo profile instead of reporting 835.000 missing shipments', () => {
    assert.throws(() => assertCoreProfile(makeConfig({ awsProfile: 'send-confinfo-test' })), /does not look like/);
  });
});

describe('renderCheck', () => {
  it('reports a read it could not make as an error', () => {
    const { script, logs } = fakeScript();

    renderCheck(script, [outcome('failed')]);

    assert.ok(logs.errors.some((line) => line.startsWith('failed: 1 request id(s)')));
  });

  it('reports an already-expired shipment as a warning, not as an error', () => {
    const { script, logs } = fakeScript();

    renderCheck(script, [outcome('expired')]);

    assert.ok(logs.warnings.some((line) => line.startsWith('expired: 1 request id(s)')));
  });

  it('says nothing about a verdict nothing landed on', () => {
    const { script, logs } = fakeScript();

    renderCheck(script, [outcome('to-extend')]);

    assert.ok(!logs.lines.some((line) => line.includes('not-due')));
  });

  it('caps the listing and says how many it held back', () => {
    const { script, logs } = fakeScript();

    renderCheck(
      script,
      Array.from({ length: 14 }, (_, index) => outcome('to-extend', `REQ_${String(index)}`)),
    );

    assert.ok(logs.lines.some((line) => line.includes('4 more, in the report')));
  });
});

describe('renderSummary', () => {
  it('states the window the selection was made against', () => {
    const { script, logs } = fakeScript();

    renderSummary(script, [outcome('to-extend')], 58, 0);

    assert.ok(logs.lines.some((line) => line.includes('58-day window')));
  });

  it('warns about dropped duplicates, each of which was a second extension', () => {
    const { script, logs } = fakeScript();

    renderSummary(script, [outcome('to-extend')], 58, 3);

    assert.ok(logs.warnings.some((line) => line.includes('3 duplicate line(s)')));
  });

  it('stays quiet when the input had no repeats', () => {
    const { script, logs } = fakeScript();

    renderSummary(script, [outcome('to-extend')], 58, 0);

    assert.ok(!logs.warnings.some((line) => line.includes('duplicate')));
  });
});

describe('renderWrites', () => {
  it('counts what landed and names what did not', () => {
    const { script, logs } = fakeScript();

    renderWrites(script, [write('extended'), write('moved'), write('failed')]);

    assert.ok(logs.lines.some((line) => line.includes('1 row(s) extended')));
    assert.ok(logs.warnings.some((line) => line.includes('moved — because')));
    assert.ok(logs.errors.some((line) => line.includes('failed — because')));
  });
});

describe('hasBlocking', () => {
  it('is true for failed, which is the run not being able to answer', () => {
    assert.equal(hasBlocking([outcome('failed')], false), true);
  });

  for (const status of ['to-extend', 'not-due', 'expired'] as const) {
    it(`is false for ${status}, which is an answer`, () => {
      assert.equal(hasBlocking([outcome(status)], false), false);
    });
  }

  it('is false for not-found by default, because the CSV header always answers that', () => {
    // The procedure hands the operator a CSV straight from the task and this
    // script reads it directly rather than guessing which line is a header.
    // Failing on not-found made the documented happy path exit 1 every time.
    assert.equal(hasBlocking([outcome('not-found')], false), false);
  });

  it('is true for not-found under --strict-not-found', () => {
    assert.equal(hasBlocking([outcome('not-found')], true), true);
  });

  it('never lets --strict-not-found hide a failed read', () => {
    assert.equal(hasBlocking([outcome('failed')], true), true);
  });
});

describe('hasFailedWrites', () => {
  it('is false when every row was extended', () => {
    assert.equal(hasFailedWrites([write('extended')]), false);
  });

  it('is false when a row had moved: the compare-and-set fired, not an error', () => {
    // `moved` means the TTL changed between read and write (likely a second run).
    // That is information for the operator, not a failure. `--force-unconditional`
    // is the opt-out for the operator who knows why and wants to overwrite it.
    assert.equal(hasFailedWrites([write('extended'), write('moved')]), false);
  });

  it('is true when a row was refused', () => {
    assert.equal(hasFailedWrites([write('failed')]), true);
  });
});

describe('exportReport', () => {
  it('writes every request id with its rows and what was written to them', async () => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'send-extend-ttl-report-'));
    const { script } = fakeScript(directory);

    try {
      await exportReport(script, 'report.json', 'json', [outcome('to-extend')], [write('extended')]);

      // eslint-disable-next-line security/detect-non-literal-fs-filename -- percorso costruito dalla mkdtemp di questo test.
      const written = JSON.parse(await fs.readFile(path.join(directory, 'report.json'), 'utf8')) as ReadonlyArray<
        Record<string, unknown>
      >;
      const rows = written[0]?.['rows'] as ReadonlyArray<Record<string, unknown>>;

      assert.equal(written[0]?.['requestId'], 'REQ_1');
      assert.equal(rows[0]?.['addressType'], 'AR_ADDRESS');
      assert.equal(rows[0]?.['write'], 'extended');
      assert.equal(rows[0]?.['ttlIso'], '1970-01-12T13:46:40.000Z');
    } finally {
      await fs.rm(directory, { recursive: true, force: true });
    }
  });

  it('writes nothing when no report was asked for', async () => {
    const { script, logs } = fakeScript();

    await exportReport(script, undefined, 'json', [outcome('to-extend')], []);

    assert.ok(!logs.lines.some((line) => line.includes('Report written')));
  });
});
