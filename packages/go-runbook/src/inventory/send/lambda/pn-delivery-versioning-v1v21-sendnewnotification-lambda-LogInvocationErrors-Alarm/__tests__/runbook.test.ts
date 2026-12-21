import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { executeWithLogs } from '../../../../../__tests__/helpers/executeWithLogs.js';
import { logRow } from '../../../../../__tests__/helpers/logRow.js';
import type { RunbookLogsExecution } from '../../../../../__tests__/helpers/RunbookLogsExecution.js';
import { logGroupIn } from '../../../../../__tests__/helpers/logGroupIn.js';
import { LAMBDA_FUNCTION } from '../knownServices.js';
import { buildRunbook } from '../runbook.js';

const TIMEOUT = 'SEND_LAMBDA_PDVV121SLLIEA_SPO-LAM-TIM';
const REQUEST_ID = '548042bd-8e48-489a-ac5c-9cfec9a48ea9';

// Real rows of 10/12/2026 and 15/07/2026.
const REPORT_TIMEOUT = `REPORT RequestId: ${REQUEST_ID}\tDuration: 30000.00 ms\tBilled Duration: 30000 ms\tMemory Size: 1024 MB\tMax Memory Used: 103 MB\tStatus: timeout\n`;
const TASK_TIMED_OUT = `2026-07-15T02:30:32.891Z\t${REQUEST_ID}\tTask timed out after 30.53 seconds\n\n`;
const NEGATIVE_ANSWER = `2026-12-10T03:44:03.937Z\t${REQUEST_ID}\tINFO\trisposta negativa:  {\n  type: 'GENERIC_ERROR',\n  status: 400,\n  title: 'Handled error',\n  detail: 'See logs for details in PN-DELIVERY',\n  errors: [\n    {\n      code: 'PN_GENERIC_INVALIDPARAMETER',\n      detail: 'Invalid taxId for recipient 0'\n    }\n  ]\n}\n`;

/** Runs the runbook: the error scan returns `errors`, the invocation query `invocation`. */
async function execute(
  errors: ReadonlyArray<string>,
  invocation: ReadonlyArray<string>,
): Promise<RunbookLogsExecution> {
  return executeWithLogs(
    buildRunbook(),
    { startTime: '2026-12-10T02:45:00.000Z', endTime: '2026-12-10T02:56:00.000Z' },
    (query, [group = '']) => {
      assert.strictEqual(group, logGroupIn(LAMBDA_FUNCTION.logGroup));
      const rows = query.includes(REQUEST_ID) ? invocation : errors;
      return rows.map((message) =>
        logRow({ '@timestamp': '2026-12-10 02:50:32.519', '@message': message, '@requestId': REQUEST_ID }),
      );
    },
  );
}

function codes(execution: RunbookLogsExecution): ReadonlyArray<string> {
  return [...new Set(execution.result.detections.map(({ knownError }) => knownError.code))];
}

describe('pn-delivery-versioning-v1v21-sendnewnotification-lambda runbook', () => {
  it('recognizes the timeout from the REPORT line and from the runtime line', async () => {
    for (const row of [REPORT_TIMEOUT, TASK_TIMED_OUT]) {
      const execution = await execute([row], [row]);
      assert.deepStrictEqual(codes(execution), [TIMEOUT], row);
      assert.equal(execution.draft?.kind, 'KNOWN_CASE');
    }
  });

  it('scans only what the alarm counts, never the GENERIC_ERROR of the 4xx answers', async () => {
    const execution = await execute([REPORT_TIMEOUT], [REPORT_TIMEOUT]);
    const scan = execution.queries[0]?.query ?? '';
    assert.match(scan, /FATAL/);
    assert.doesNotMatch(scan, /like 'ERROR'/);
    assert.deepStrictEqual(codes(await execute([NEGATIVE_ANSWER], [NEGATIVE_ANSWER])), []);
  });
});
