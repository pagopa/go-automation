import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { executeWithLogs } from '../../../../../__tests__/helpers/executeWithLogs.js';
import { logRow } from '../../../../../__tests__/helpers/logRow.js';
import type { RunbookLogsExecution } from '../../../../../__tests__/helpers/RunbookLogsExecution.js';
import { logGroupIn } from '../../../../../__tests__/helpers/logGroupIn.js';
import { LAMBDA_FUNCTION } from '../knownServices.js';
import { buildRunbook } from '../runbook.js';

const TIMEOUT = 'SEND_LAMBDA_PLCSCDDA_CSO-ING-TIM';
const SERVICE_ERROR = 'SEND_LAMBDA_PLCSCDDA_CSO-SER-ERR';
const HTML_503 = 'SEND_LAMBDA_PLCSCDDA_KON-503-HTM-RES';
const REQUEST_ID = 'cbdb98bb-c144-419d-9231-f5b67c974866';

/** A JSON structured row of the Lambda: the request id is a top-level field, there is no `@requestId`. */
function row(level: string, message: unknown): string {
  return JSON.stringify({ timestamp: '2026-10-27T10:20:26.160Z', level, requestId: REQUEST_ID, message });
}

// Real rows of 27/10/2026 and 10/12/2026, stack traces shortened.
const CSOST_ERROR = row('ERROR', {
  errorType: 'Error',
  errorMessage: 'CSOST Service error',
  stackTrace: [
    'Error: CSOST Service error',
    '    at processSafeStorageEvent (/var/task/src/app/eventProcessor.js:136:11)',
    '    at async processEvent (/var/task/src/app/eventProcessor.js:144:9)',
  ],
});
const CSOST_TIMEOUT = row(
  'WARN',
  "[DOWNSTREAM] Service CSost Ingestion returned errors {\n  res: {\n    code: 'E_GEN_9999',\n    message: 'Timeout expired.  The timeout period elapsed prior to completion of the operation or the server is not responding.',\n    detail: null,\n    level: 'Error',\n    extendedData: null\n  }\n}",
);
const KONECTA_503 = row(
  'INFO',
  JSON.stringify({
    eventType: 'downstream_http_call',
    timestamp: '2026-12-10T14:41:38.036Z',
    clientName: 'KONECTA-LEGAL-CONSERVATION',
    method: 'POST',
    url: 'https://conservazione-api-pagopa.comdata-pa.it/c.sostapi/api/v1/uploads/remote',
    host: 'conservazione-api-pagopa.comdata-pa.it',
    status: 503,
    success: false,
    outcome: 'SERVER_ERROR',
    durationMs: 58,
    errorType: null,
    errorMessage: null,
  }),
);
const HTML_ERROR = row('ERROR', {
  errorType: 'SyntaxError',
  errorMessage: 'Unexpected token \'<\', "<html><bod"... is not valid JSON',
  stackTrace: [
    'SyntaxError: Unexpected token \'<\', "<html><bod"... is not valid JSON',
    '    at JSON.parse (<anonymous>)',
  ],
});
const FETCH_FAILED = row('ERROR', { errorType: 'TypeError', errorMessage: 'fetch failed', stackTrace: [] });

/** Runs the runbook: the error scan returns `errors`, the invocation query `invocation`. */
async function execute(
  errors: ReadonlyArray<string>,
  invocation: ReadonlyArray<string>,
): Promise<RunbookLogsExecution> {
  return executeWithLogs(
    buildRunbook(),
    { startTime: '2026-10-27T10:15:00.000Z', endTime: '2026-10-27T10:25:00.000Z' },
    (query, [group = '']) => {
      assert.strictEqual(group, logGroupIn(LAMBDA_FUNCTION.logGroup));
      const rows = query.includes(REQUEST_ID) ? invocation : errors;
      return rows.map((message) => logRow({ '@timestamp': '2026-10-27 10:20:26.160', '@message': message }));
    },
  );
}

function codes(execution: RunbookLogsExecution): ReadonlyArray<string> {
  return [...new Set(execution.result.detections.map(({ knownError }) => knownError.code))];
}

describe('pn-legalConservationStarter CSost downstream runbook', () => {
  it('reconstructs the invocation from the request id of the JSON rows', async () => {
    const execution = await execute([CSOST_ERROR], [CSOST_TIMEOUT, CSOST_ERROR]);
    assert.ok(execution.queries.some(({ query }) => query.includes(REQUEST_ID)));
    assert.deepStrictEqual(codes(execution), [TIMEOUT]);
    assert.equal(execution.draft?.kind, 'KNOWN_CASE');
  });

  it('recognizes the CSost service error without the timeout', async () => {
    assert.deepStrictEqual(codes(await execute([CSOST_ERROR], [CSOST_ERROR])), [SERVICE_ERROR]);
  });

  it('recognizes the HTML 503 of Konecta, as on 10/12/2026', async () => {
    assert.deepStrictEqual(codes(await execute([HTML_ERROR], [KONECTA_503, HTML_ERROR])), [HTML_503]);
  });

  it('scans the rows the alarm counts, not the WARN and INFO of the downstream calls', async () => {
    const scan = (await execute([CSOST_ERROR], [CSOST_ERROR])).queries[0]?.query ?? '';
    assert.match(scan, /level = 'ERROR'/);
    assert.doesNotMatch(scan, /like 'ERROR'/);
  });

  it('leaves the HTML error without the 503 and the fetch failure unknown', async () => {
    assert.deepStrictEqual(codes(await execute([HTML_ERROR], [HTML_ERROR])), []);
    assert.deepStrictEqual(codes(await execute([FETCH_FAILED], [CSOST_TIMEOUT, FETCH_FAILED])), []);
  });
});
