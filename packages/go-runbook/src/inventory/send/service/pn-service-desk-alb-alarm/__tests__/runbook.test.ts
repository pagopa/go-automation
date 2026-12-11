import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { GOLogsInsightsResultField } from '@pagopa/go-aws/cloudwatch-logs/insights';
import { GOLogger } from '@pagopa/go-common/logging';
import { RunbookEngine, type RunbookExecutionResult } from '../../../../../engine/index.js';
import { createTestServiceRegistry } from '../../../../../toolkits/send/index.js';
import { buildRunbook } from '../runbook.js';
import { treeNodeVars } from '../../../../../__tests__/helpers/treeNodeVars.js';
import { withSameReaderAccounts } from '../../../../../__tests__/helpers/withSameReaderAccounts.js';

const TRACE_ID = '1-6ac782cf-29dda2b21b4f9db14013b7a0';
const HOST = 'http://internal-lb.example:8080';
const NOT_FOUND = `[AUD_CA_VIEW_NOTIFICATION] FAILURE - errorReason = 404 Not Found from GET ${HOST}/delivery-private/notifications/TEST-IUN, An error occurred while calling the service to obtain sent notifications`;
const GONE = `errorReason = 410 Gone from GET ${HOST}/delivery-private/notifications/received/TEST-IUN/attachments/documents/0, An error occurred while calling the service to obtain notification document`;
type Rows = ReadonlyArray<ReadonlyArray<GOLogsInsightsResultField>>;

function row(message: string): ReadonlyArray<GOLogsInsightsResultField> {
  return [
    { field: 'level', value: 'ERROR' },
    { field: 'message', value: message },
    { field: 'trace_id', value: TRACE_ID },
    { field: '@message', value: JSON.stringify({ message, trace_id: TRACE_ID, level: 'ERROR' }) },
  ];
}

async function execute(
  errors: Rows,
  flow: Rows = [],
  denied = false,
): Promise<{
  result: RunbookExecutionResult;
  queries: string[];
}> {
  const queries: string[] = [];
  const result = await new RunbookEngine(new GOLogger()).execute(
    buildRunbook(),
    new Map([
      ['startTime', '2026-10-08T11:45:33Z'],
      ['endTime', '2026-10-08T11:55:33Z'],
    ]),
    withSameReaderAccounts(
      createTestServiceRegistry({
        cloudWatchLogs: {
          forTarget() {
            assert.fail('Runbooks must use the injected service without replacing its execution target');
          },
          // eslint-disable-next-line @typescript-eslint/require-await
          async queryWithStatistics(
            groups: ReadonlyArray<string>,
            query: string,
            _range: unknown,
            options: { logGroupResolutionMode?: string },
          ) {
            assert.deepStrictEqual(groups, ['/aws/ecs/pn-service-desk']);
            assert.strictEqual(options.logGroupResolutionMode, 'search-configured-profiles');
            if (denied) throw new Error('AccessDeniedException');
            queries.push(query);
            const rows = queries.length === 1 ? errors : flow;
            return {
              rows,
              statistics: { bytesScanned: 1, recordsScanned: rows.length, recordsMatched: rows.length },
              queryExecutions: [],
            };
          },
        },
      }),
    ),
  );
  return { result, queries };
}

describe('service desk runbook with injected AWS services', () => {
  it('recognizes the documented 404 through the injected reader', async () => {
    const { result } = await execute([row(NOT_FOUND)]);
    assert.strictEqual(result.status, 'completed');
    assert.deepStrictEqual(
      result.detections.map(({ knownError }) => knownError.code),
      ['SEND_SERVICE_PSDAA_SER-DES-VIE-NOT-NOT-FOU'],
    );
    assert.strictEqual(result.detections[0]?.knownError.analysis?.proposedStatus, 'IN_PROGRESS');
    assert.strictEqual(treeNodeVars(result).get('serviceDeskTraceId'), TRACE_ID);
  });
  it('recognizes the 410 signature and reuses the same reader and trace for correlation', async () => {
    const { result, queries } = await execute(
      [row('[AUD_CA_DOC_AVAILABLE] FAILURE - errorReason = See logs for details in PN-SERVICE-DESK')],
      [row(GONE)],
    );
    assert.strictEqual(result.status, 'completed');
    assert.strictEqual(queries.length, 2);
    assert.ok(queries[1]?.includes(TRACE_ID));
    assert.deepStrictEqual(
      result.detections.map(({ knownError }) => knownError.code),
      ['SEND_SERVICE_PSDAA_SER-DES-NOT-DOC-GON'],
    );
    assert.strictEqual(result.detections[0]?.knownError.analysis?.resolution, 'Risoluzione non documentata.');
  });
  it('does not classify generic audit errors, other 404s or other document statuses', async () => {
    for (const message of [
      '[AUD_CA_DOC_AVAILABLE] FAILURE',
      NOT_FOUND.replace('AUD_CA_VIEW_NOTIFICATION', 'OTHER_AUDIT'),
      GONE.replace('410 Gone', '500 Internal Server Error'),
    ]) {
      const { result } = await execute([row(message)]);
      assert.deepStrictEqual(result.detections, []);
    }
  });
  it('surfaces an inaccessible configured source without falling back to a hardcoded account', async () => {
    const { result } = await execute([row(NOT_FOUND)], [], true);
    assert.strictEqual(result.status, 'failed');
    assert.deepStrictEqual(result.detections, []);
  });
});
