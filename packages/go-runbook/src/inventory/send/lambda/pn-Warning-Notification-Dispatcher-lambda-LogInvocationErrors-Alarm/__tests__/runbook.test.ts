import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { executeWithLogs } from '../../../../../__tests__/helpers/executeWithLogs.js';
import { logGroupIn } from '../../../../../__tests__/helpers/logGroupIn.js';
import { logRow } from '../../../../../__tests__/helpers/logRow.js';
import type { RunbookLogsExecution } from '../../../../../__tests__/helpers/RunbookLogsExecution.js';
import { LAMBDA_FUNCTION } from '../knownServices.js';
import { buildRunbook } from '../runbook.js';

const TRACEBACK = `Traceback (most recent call last):
  File "/var/task/index.py", line 27, in lambda_handler
    handle_record(record)`;
const NO_ROUTE = `[ERROR] ValueError: No route matched the warning message
${TRACEBACK}
  File "/var/task/index.py", line 44, in handle_record
    raise ValueError('No route matched the warning message')`;
const ROUTING_PARAMETER = `[ERROR] RuntimeError: Unable to read routing parameter from cache
${TRACEBACK}
  File "/var/task/index.py", line 41, in handle_record
    routes = parse_routes(routing_config())
  File "/var/task/index.py", line 122, in routing_config
    raise RuntimeError('Unable to read routing parameter from cache') from error`;
const CHANNEL_NOT_FOUND = `[ERROR] RuntimeError: Slack API error: {"error":"channel_not_found"}
${TRACEBACK}
  File "/var/task/index.py", line 102, in handle_record
    post_to_slack(output_message)
  File "/var/task/index.py", line 408, in post_to_slack
    return slack_api('chat.postMessage', payload)
  File "/var/task/index.py", line 438, in slack_api
    raise RuntimeError('Slack API error: %s' % json.dumps(error_details, separators=(',', ':')))`;

/** Runs the runbook on error rows as the Python runtime writes them, without a request id. */
async function execute(message: string): Promise<RunbookLogsExecution> {
  return executeWithLogs(
    buildRunbook(),
    { startTime: '2026-12-16T13:05:00.000Z', endTime: '2026-12-16T13:15:00.000Z' },
    (_query, [group = '']) => {
      assert.strictEqual(group, logGroupIn(LAMBDA_FUNCTION.logGroup));
      return [logRow({ '@timestamp': '2026-12-16 13:10:23.965', '@message': message })];
    },
  );
}

describe('Warning Notification Dispatcher Lambda runbook', () => {
  it('recognizes each error of the real occurrences, and only that one', async () => {
    for (const [code, message] of [
      ['SEND_LAMBDA_PWNDLLIEA_NO-ROU-MAT', NO_ROUTE],
      ['SEND_LAMBDA_PWNDLLIEA_ROU-PAR-CAC', ROUTING_PARAMETER],
      ['SEND_LAMBDA_PWNDLLIEA_SLA-CHA-NOT-FOU', CHANNEL_NOT_FOUND],
    ] as const) {
      const { matchedIds, draft } = await execute(message);
      assert.deepStrictEqual(matchedIds, [code]);
      assert.strictEqual(draft?.kind, 'KNOWN_CASE');
    }
  });

  it('leaves another Slack API error unknown', async () => {
    const { matchedIds } = await execute(CHANNEL_NOT_FOUND.replace('channel_not_found', 'invalid_auth'));
    assert.deepStrictEqual(matchedIds, []);
  });
});
