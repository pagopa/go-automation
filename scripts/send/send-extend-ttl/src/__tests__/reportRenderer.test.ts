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

import { resolveCoreProfile } from '../libs/assertInputs.js';
import {
  exportReport,
  hasBlocking,
  hasFailedWrites,
  renderCheck,
  renderSummary,
  renderWrites,
  reportPrefix,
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
    ...(status !== 'extended' && { detail: 'because' }),
  };
}

describe('resolveCoreProfile', () => {
  it('returns the profile of the account that owns the table', () => {
    assert.equal(resolveCoreProfile(makeConfig({ awsProfiles: ['send-core-test'] })), 'send-core-test');
  });

  it('accepts a production core profile, because this job runs there', () => {
    assert.equal(resolveCoreProfile(makeConfig({ awsProfiles: ['send-core-prod'] })), 'send-core-prod');
  });

  it('returns the plain name of a profile declared with a fallback', () => {
    assert.equal(
      resolveCoreProfile(makeConfig({ awsProfiles: ['send-core-test:send-confinfo-test'] })),
      'send-core-test',
    );
  });

  it('refuses a confinfo profile instead of reporting 835.000 missing shipments', () => {
    assert.throws(() => resolveCoreProfile(makeConfig({ awsProfiles: ['send-confinfo-test'] })), /does not look like/);
  });

  it('refuses anything but exactly one profile', () => {
    for (const awsProfiles of [[], ['send-core-test', 'send-confinfo-test']]) {
      assert.throws(() => resolveCoreProfile(makeConfig({ awsProfiles })), /Pass exactly one profile/);
    }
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
  /** Legge un file del report. */
  async function readReport(directory: string, status: string): Promise<ReadonlyArray<Record<string, unknown>>> {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- percorso costruito dalla mkdtemp di questo test.
    const text = await fs.readFile(path.join(directory, `run-${status}.json`), 'utf8');
    return JSON.parse(text) as ReadonlyArray<Record<string, unknown>>;
  }

  it('writes five files, each holding only its verdict, with what was written to the rows', async () => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'send-extend-ttl-report-'));
    const { script } = fakeScript(directory);

    try {
      const paths = await exportReport(
        script,
        'run',
        [
          outcome('to-extend', 'A'),
          outcome('not-due', 'B'),
          outcome('not-found', 'C'),
          outcome('expired', 'D'),
          outcome('failed', 'E'),
        ],
        [{ ...write('extended'), requestId: 'A' }],
      );

      assert.equal(paths.length, 5);
      const toExtend = await readReport(directory, 'to-extend');
      const rows = toExtend[0]?.['rows'] as ReadonlyArray<Record<string, unknown>>;

      assert.deepEqual(
        toExtend.map((row) => row['requestId']),
        ['A'],
      );
      assert.equal(rows[0]?.['write'], 'extended');
      assert.equal(rows[0]?.['ttlIso'], '1970-01-12T13:46:40.000Z');
      assert.deepEqual(
        (await readReport(directory, 'not-due')).map((row) => row['requestId']),
        ['B'],
      );
      assert.deepEqual(
        (await readReport(directory, 'not-found')).map((row) => row['requestId']),
        ['C'],
      );
      assert.deepEqual(
        (await readReport(directory, 'expired')).map((row) => row['requestId']),
        ['D'],
      );
      assert.deepEqual(
        (await readReport(directory, 'failed')).map((row) => row['requestId']),
        ['E'],
      );
    } finally {
      await fs.rm(directory, { recursive: true, force: true });
    }
  });

  it('writes empty files for a verdict with no outcomes, and for no outcomes at all', async () => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'send-extend-ttl-report-'));
    const { script } = fakeScript(directory);

    try {
      await exportReport(script, 'run', [], []);

      for (const status of ['to-extend', 'not-due', 'not-found', 'expired', 'failed']) {
        assert.deepEqual(await readReport(directory, status), []);
      }
    } finally {
      await fs.rm(directory, { recursive: true, force: true });
    }
  });
});

describe('reportPrefix', () => {
  it('stamps the run time by default', () => {
    assert.equal(
      reportPrefix(undefined, new Date('2026-10-22T08:09:10.123Z')),
      'send-extend-ttl-2026-10-22T08-09-10-123Z',
    );
  });

  it('keeps a given prefix', () => {
    assert.equal(reportPrefix('ttl-check', new Date()), 'ttl-check');
  });

  it('strips a trailing .json', () => {
    assert.equal(reportPrefix('ttl-check.json', new Date()), 'ttl-check');
  });
});
