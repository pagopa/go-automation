import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { executeWithLogs } from '../../../../../__tests__/helpers/executeWithLogs.js';
import { logRow } from '../../../../../__tests__/helpers/logRow.js';
import type { RunbookLogsExecution } from '../../../../../__tests__/helpers/RunbookLogsExecution.js';
import { logGroupIn } from '../../../../../__tests__/helpers/logGroupIn.js';
import { LAMBDA_FUNCTION } from '../knownServices.js';
import { buildRunbook } from '../runbook.js';

const HOST_NOT_FOUND = 'SEND_LAMBDA_PLCSLIEA_KON-HOS-NOT-FOU-TIM';
const CONNECTION_ATTEMPT = 'SEND_LAMBDA_PLCSLIEA_CSO-CON-ATT-FAI';
const LAMBDA_TIMEOUT = 'SEND_LAMBDA_COMMON_LAM-TIM';
const REQUEST_ID = 'b0f7fd5d-0404-43ea-9150-6d34d286a931';

// Real JSON rows of 10/12/2026, stack trace shortened.
const CONNECTION_WARN = JSON.stringify({
  timestamp: '2026-12-10T22:21:01.758Z',
  level: 'WARN',
  requestId: REQUEST_ID,
  message:
    "[DOWNSTREAM] Service CSost Ingestion returned errors {\n  res: {\n    code: 'E_GEN_9999',\n    message: 'A connection attempt failed because the connected party did not properly respond after a period of time, or established connection failed because connected host has failed to respond. (csostpa.pi.objecthost.it:443)',\n    detail: null,\n    level: 'Error',\n    extendedData: null\n  }\n}",
});
const CSOST_ERROR = JSON.stringify({
  timestamp: '2026-12-10T22:21:01.759Z',
  level: 'ERROR',
  requestId: REQUEST_ID,
  message: {
    errorType: 'Error',
    errorMessage: 'CSOST Service error',
    stackTrace: [
      'Error: CSOST Service error',
      '    at processSafeStorageEvent (/var/task/src/app/eventProcessor.js:136:11)',
    ],
  },
});
const RUNTIME_DONE = `{"time":"2026-12-10T22:21:16.422Z","type":"platform.runtimeDone","record":{"requestId":"${REQUEST_ID}","status":"timeout","metrics":{"durationMs":180000.601,"producedBytes":0}}}`;
const PLATFORM_REPORT = `{"time":"2026-12-10T22:21:16.521Z","type":"platform.report","record":{"requestId":"${REQUEST_ID}","metrics":{"durationMs":180000.0,"billedDurationMs":180000,"memorySizeMB":128,"maxMemoryUsedMB":118},"status":"timeout"}}`;

// Tab-separated rows of the time before JSON: the warning of 04/06/2026 as the page quotes it, the rest of 15/10/2026.
const HOST_WARN = `2026-06-04T07:05:12.000Z\t${REQUEST_ID}\tWARN\t[DOWNSTREAM] Service CSost Ingestion returned errors {\n  res: {\n    code: 'E_GEN_9999',\n    message: 'No such host is known. (csostpa.pi.objecthost.it:443)',\n    detail: null,\n    level: 'Error',\n    extendedData: null\n  }\n}\n`;
const FETCH_FAILED = `2026-10-15T16:59:16.000Z\t${REQUEST_ID}\tERROR\tTypeError: fetch failed\n    at node:internal/deps/undici/undici:13510:13\n    at async internalIngestDocument (/var/task/src/app/csostClient.js:44:22)\n`;
const REPORT_TIMEOUT = `REPORT RequestId: ${REQUEST_ID}\tDuration: 180000.00 ms\tBilled Duration: 180000 ms\tMemory Size: 128 MB\tMax Memory Used: 120 MB\tStatus: timeout\n`;

/** Runs the runbook: the error scan returns `errors`, the invocation query `invocation`. */
async function execute(
  errors: ReadonlyArray<string>,
  invocation: ReadonlyArray<string>,
): Promise<RunbookLogsExecution> {
  return executeWithLogs(
    buildRunbook(),
    { startTime: '2026-12-10T22:15:00.000Z', endTime: '2026-12-10T22:25:00.000Z' },
    (query, [group = '']) => {
      assert.strictEqual(group, logGroupIn(LAMBDA_FUNCTION.logGroup));
      const rows = query.includes(REQUEST_ID) ? invocation : errors;
      return rows.map((message) => logRow({ '@timestamp': '2026-12-10 22:21:01.759', '@message': message }));
    },
  );
}

function codes(execution: RunbookLogsExecution): ReadonlyArray<string> {
  return [...new Set(execution.result.detections.map(({ knownError }) => knownError.code))];
}

describe('pn-legalConservationStarter LogInvocationErrors runbook', () => {
  it('recognizes the CSost connection timeout, with and without the timeout of the Lambda', async () => {
    const timedOut = await execute([CSOST_ERROR], [CONNECTION_WARN, CSOST_ERROR, RUNTIME_DONE, PLATFORM_REPORT]);
    assert.deepStrictEqual(codes(timedOut), [CONNECTION_ATTEMPT]);
    assert.equal(timedOut.draft?.kind, 'KNOWN_CASE');
    assert.deepStrictEqual(codes(await execute([CSOST_ERROR], [CONNECTION_WARN, CSOST_ERROR])), [CONNECTION_ATTEMPT]);
  });

  it('keeps the platform lines of the scan in the invocation they report on', async () => {
    const rows = [CONNECTION_WARN, CSOST_ERROR, RUNTIME_DONE, PLATFORM_REPORT];
    const execution = await execute([CSOST_ERROR, RUNTIME_DONE, PLATFORM_REPORT], rows);
    assert.deepStrictEqual(
      execution.result.detections.map(({ knownError }) => knownError.code),
      [CONNECTION_ATTEMPT],
    );
    assert.deepStrictEqual(codes(await execute([PLATFORM_REPORT], [PLATFORM_REPORT])), [LAMBDA_TIMEOUT]);
  });

  it('recognizes the unresolved CSost host that ends in the timeout of the Lambda', async () => {
    assert.deepStrictEqual(codes(await execute([REPORT_TIMEOUT], [HOST_WARN, REPORT_TIMEOUT])), [HOST_NOT_FOUND]);
  });

  it('keeps the shared timeout for the other failures and nothing without a timeout', async () => {
    assert.deepStrictEqual(codes(await execute([FETCH_FAILED, REPORT_TIMEOUT], [FETCH_FAILED, REPORT_TIMEOUT])), [
      LAMBDA_TIMEOUT,
    ]);
    assert.deepStrictEqual(codes(await execute([CSOST_ERROR], [HOST_WARN, CSOST_ERROR])), []);
  });

  it('scans the rows the alarm counts, not the WARN and INFO of the downstream calls', async () => {
    const scan = (await execute([CSOST_ERROR], [CSOST_ERROR])).queries[0]?.query ?? '';
    assert.match(scan, /level = 'ERROR'/);
    assert.match(scan, /\\tERROR\\t/);
    assert.doesNotMatch(scan, /like 'ERROR'/);
  });
});
