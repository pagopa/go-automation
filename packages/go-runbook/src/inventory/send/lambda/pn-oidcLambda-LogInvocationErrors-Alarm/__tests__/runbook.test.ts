import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { executeWithLogs } from '../../../../../__tests__/helpers/executeWithLogs.js';
import { logGroupIn } from '../../../../../__tests__/helpers/logGroupIn.js';
import { logRow } from '../../../../../__tests__/helpers/logRow.js';
import type { RunbookLogsExecution } from '../../../../../__tests__/helpers/RunbookLogsExecution.js';
import { LAMBDA_FUNCTION } from '../knownServices.js';
import { buildRunbook } from '../runbook.js';

const TRAILING_DOT = {
  timestamp: '2026-12-10T12:37:24.935Z',
  requestId: '02f6c98b-99aa-4e51-901d-a4fdf10c746e',
  message: 'Origin: https://cittadini.notifichedigitali.it. is not allowed\n',
} as const;
const TRANSLATE = {
  timestamp: '2026-12-10T10:11:37.521Z',
  requestId: '34996eaa-260e-4820-826b-d83ab67bc0b8',
  message: 'Origin: https://cittadini-notifichedigitali-it.translate.goog is not allowed\n',
} as const;

interface ErrorLine {
  readonly timestamp: string;
  readonly requestId: string;
  readonly message: string;
}

/** Runs the runbook with one error line of the Lambda log group. */
async function execute(line: ErrorLine): Promise<RunbookLogsExecution> {
  return executeWithLogs(
    buildRunbook(),
    { startTime: '2026-12-10T12:28:18.823Z', endTime: '2026-12-10T12:38:18.823Z' },
    (query, [group = '']) => {
      assert.strictEqual(group, logGroupIn(LAMBDA_FUNCTION.logGroup));
      return query.includes(line.requestId)
        ? []
        : [
            logRow({
              '@timestamp': line.timestamp.replace('T', ' ').replace('Z', ''),
              '@message': `${line.timestamp}\t${line.requestId}\tERROR\t${line.message}`,
              '@requestId': line.requestId,
            }),
          ];
    },
  );
}

describe('pn-oidcLambda runbook', () => {
  it('recognizes a not-allowed origin on the real log lines of the Lambda', async () => {
    for (const line of [TRAILING_DOT, TRANSLATE]) {
      const { result, draft } = await execute(line);
      assert.deepStrictEqual(
        result.detections.map((detection) => detection.knownError.code),
        ['SEND_LAMBDA_POLLIEA_ORI-NOT-ALL'],
        line.message,
      );
      assert.strictEqual(draft?.kind, 'KNOWN_CASE');
      assert.strictEqual(draft.proposedStatus, 'IN_PROGRESS');
    }
  });

  it('keeps an undocumented error of the Lambda unknown', async () => {
    const { result, draft } = await execute({
      ...TRAILING_DOT,
      message: 'External service pn-emd-integration returned errors {\n',
    });
    assert.deepStrictEqual(result.detections, []);
    assert.strictEqual(draft?.kind, 'UNKNOWN_CASE_CONTEXT');
  });
});
