import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { KNOWN_ERRORS } from '../knownErrors.js';
import { createTestContext } from '../../../../../__tests__/helpers/createTestContext.js';
import { executeWithLogs } from '../../../../../__tests__/helpers/executeWithLogs.js';
import { matchingKnownErrorCodes } from '../../../../../__tests__/helpers/knownErrorMatching.js';
import { logRow } from '../../../../../__tests__/helpers/logRow.js';
import type { RunbookLogsExecution } from '../../../../../__tests__/helpers/RunbookLogsExecution.js';
import { LAMBDA_FUNCTION } from '../knownServices.js';
import { buildRunbook } from '../runbook.js';
import { treeNodeVars } from '../../../../../__tests__/helpers/treeNodeVars.js';
import { logGroupIn } from '../../../../../__tests__/helpers/logGroupIn.js';

const REQUEST_ID = '5e3c2dd2-721f-4d6b-81ea-d254b71167a3';
const CIRCULAR_CODE = 'SEND_LAMBDA_PB2ALLIEA_JSO-CIR-STR';
const RESOLUTION =
  "Errore noto, già segnalato a Infra SEND. L'analisi si conclude in autonomia dal team GO, senza altro confronto.";
const STACK_TAIL = [
  '    at JSON.stringify (<anonymous>)',
  '    at Logger.error (/var/task/src/app/modules/logger/index.js:32:37)',
  '    at handleEvent (/var/task/src/app/eventHandler.js:149:14)',
  '    at process.processTicksAndRejections (node:internal/process/task_queues:103:5)',
] as const;

/** Builds the `Invoke Error` message the Lambda runtime logs for a TypeError with the given message lines. */
function invokeError(lines: ReadonlyArray<string>, stackTail: ReadonlyArray<string> = STACK_TAIL): string {
  const [first = '', ...rest] = lines;
  return `Invoke Error \t${JSON.stringify({
    errorType: 'TypeError',
    errorMessage: lines.join('\n'),
    stack: [`TypeError: ${first}`, ...rest, ...stackTail],
  })}\n`;
}

// Real UAT rows of 2026-12-15 and 2026-12-14, after the timestamp, requestId and level prefix.
const CLIENT_REQUEST = invokeError([
  'Converting circular structure to JSON',
  "    --> starting at object with constructor 'ClientRequest'",
  "    |     property 'res' -> object with constructor 'IncomingMessage'",
  "    --- property 'req' closes the circle",
]);
const SOCKET = invokeError([
  'Converting circular structure to JSON',
  "    --> starting at object with constructor 'Socket'",
  "    |     property 'parser' -> object with constructor 'HTTPParser'",
  "    --- property 'socket' closes the circle",
]);

/** Runs the runbook: the error scan returns `errors`, the invocation query `invocation`. */
async function execute(
  errors: ReadonlyArray<string>,
  invocation: ReadonlyArray<string> = [],
): Promise<RunbookLogsExecution> {
  return executeWithLogs(
    buildRunbook(),
    { startTime: '2026-12-15T14:15:41.956Z', endTime: '2026-12-15T14:25:41.956Z' },
    (query, [group = '']) => {
      assert.strictEqual(group, logGroupIn(LAMBDA_FUNCTION.logGroup));
      const isInvocation = query.includes(REQUEST_ID);
      return (isInvocation ? invocation : errors).map((message) =>
        logRow({
          '@timestamp': '2026-12-15 14:20:41.956',
          '@message': isInvocation ? message : `2026-12-15T14:20:41.956Z\t${REQUEST_ID}\tERROR\t${message}`,
          '@requestId': REQUEST_ID,
        }),
      );
    },
  );
}

describe('B2B authorizer Lambda runbook', () => {
  it('recognizes the circular structure TypeError of both real variants', async () => {
    const report = `REPORT RequestId: ${REQUEST_ID}\tDuration: 1168.8 ms\tMemory Size: 512 MB\tMax Memory Used: 164 MB\tStatus: error`;
    for (const message of [CLIENT_REQUEST, SOCKET]) {
      const { result, draft, queries } = await execute([message], [report]);
      assert.deepStrictEqual(
        result.detections.map((c) => c.knownError.code),
        [CIRCULAR_CODE],
      );
      assert.strictEqual(draft?.kind, 'KNOWN_CASE');
      assert.strictEqual(draft.proposedStatus, 'IN_PROGRESS');
      assert.strictEqual(draft.conclusionNotes, RESOLUTION);
      assert.strictEqual(queries.length, 2);
      assert.ok(queries[1]?.query.includes(REQUEST_ID));
      assert.strictEqual(treeNodeVars(result).get('lambdaRequestId'), REQUEST_ID);
    }
  });

  it('recognizes each real variant found only in the reconstructed invocation', async () => {
    for (const message of [CLIENT_REQUEST, SOCKET]) {
      const { result, draft, queries } = await execute(
        ['Error: unrelated failure'],
        [`2026-12-15T14:20:41.956Z\t${REQUEST_ID}\tERROR\t${message}`],
      );
      assert.strictEqual(queries.length, 2);
      assert.deepStrictEqual(
        result.detections.map((c) => c.knownError.code),
        [CIRCULAR_CODE],
      );
      assert.strictEqual(draft?.kind, 'KNOWN_CASE');
    }
  });

  it('keeps empty logs and unrelated errors unknown', async () => {
    for (const messages of [[], ['Error: unknown failure']]) {
      const { result, draft } = await execute(messages);
      assert.deepStrictEqual(result.detections, []);
      assert.strictEqual(draft?.kind, 'UNKNOWN_CASE_CONTEXT');
    }
  });

  it('requires the circular structure TypeError raised by JSON.stringify on one evidence row', () => {
    const split = CLIENT_REQUEST.indexOf('    at JSON.stringify');
    const fragments = [CLIENT_REQUEST.slice(0, split), CLIENT_REQUEST.slice(split)];
    const joined = createTestContext({
      stepResults: { 'query-lambda-errors': [[{ field: '@message', value: fragments.join('') }]] },
    });
    assert.deepStrictEqual(matchingKnownErrorCodes(KNOWN_ERRORS, joined), [CIRCULAR_CODE]);
    for (const messages of [
      ['TypeError: Converting circular structure to JSON'],
      [invokeError(['Converting circular structure to JSON'], ['    at Logger.error (index.js:32:37)'])],
      [invokeError(['Do not know how to serialize a BigInt'])],
      fragments,
      [CLIENT_REQUEST.replace('/var/task/src/app/modules/logger/', '/var/task/node_modules/vendor/logger/')],
      [
        CLIENT_REQUEST.replace(
          '/var/task/src/app/modules/logger/',
          '/var/task/node_modules/vendor/src/app/modules/logger/',
        ),
      ],
      [
        CLIENT_REQUEST.replace(
          'at Logger.error (/var/task/src/app/modules/logger/index.js:32:37)',
          'at buildPolicy (/var/task/src/app/policy.js:12:5)',
        ),
      ],
    ]) {
      const context = createTestContext({
        stepResults: { 'query-lambda-errors': messages.map((value) => [{ field: '@message', value }]) },
      });
      assert.deepStrictEqual(matchingKnownErrorCodes(KNOWN_ERRORS, context), [], messages.join(' | '));
    }
  });
});
