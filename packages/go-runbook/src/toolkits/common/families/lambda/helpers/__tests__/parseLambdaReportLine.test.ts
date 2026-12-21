import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { parseLambdaReportLine } from '../parseLambdaReportLine.js';

const REPORT =
  'REPORT RequestId: d848f0c5-1089-5c2b-9a3b-91a94511ee52  Duration: 10000.00 ms Billed Duration: 10434 ms   ' +
  'Memory Size: 128 MB Max Memory Used: 102 MB Init Duration: 433.75 ms    Status: timeout';

// The runtime lines of a Lambda with JSON logs, as pn-legalConservationStarter wrote them on 10/12/2026.
const PLATFORM_REPORT =
  '{"time":"2026-12-10T22:21:16.521Z","type":"platform.report","record":{"requestId":"b0f7fd5d-0404-43ea-9150-6d34d286a931",' +
  '"metrics":{"durationMs":180000.0,"billedDurationMs":180000,"memorySizeMB":128,"maxMemoryUsedMB":118},"status":"timeout"}}';
const RUNTIME_DONE =
  '{"time":"2026-12-10T22:21:16.422Z","type":"platform.runtimeDone","record":{"requestId":"b0f7fd5d-0404-43ea-9150-6d34d286a931",' +
  '"status":"timeout","metrics":{"durationMs":180000.601,"producedBytes":0}}}';

describe('parseLambdaReportLine', () => {
  it('returns undefined for non-REPORT lines', () => {
    assert.strictEqual(parseLambdaReportLine('START RequestId: x'), undefined);
    assert.strictEqual(parseLambdaReportLine('[ERROR] boom'), undefined);
  });

  it('parses all REPORT fields, distinguishing Duration from Billed Duration', () => {
    const info = parseLambdaReportLine(REPORT);
    assert.ok(info !== undefined);
    assert.strictEqual(info.requestId, 'd848f0c5-1089-5c2b-9a3b-91a94511ee52');
    assert.strictEqual(info.durationMs, 10000);
    assert.strictEqual(info.billedDurationMs, 10434);
    assert.strictEqual(info.memorySizeMb, 128);
    assert.strictEqual(info.maxMemoryUsedMb, 102);
    assert.strictEqual(info.status, 'timeout');
  });

  it('parses the platform.report record of a Lambda with JSON logs', () => {
    assert.deepStrictEqual(parseLambdaReportLine(PLATFORM_REPORT), {
      requestId: 'b0f7fd5d-0404-43ea-9150-6d34d286a931',
      durationMs: 180000,
      billedDurationMs: 180000,
      memorySizeMb: 128,
      maxMemoryUsedMb: 118,
      status: 'timeout',
    });
  });

  it('returns undefined for the other platform records and for a truncated record', () => {
    assert.strictEqual(parseLambdaReportLine(RUNTIME_DONE), undefined);
    assert.strictEqual(parseLambdaReportLine(PLATFORM_REPORT.slice(0, -2)), undefined);
  });
});
