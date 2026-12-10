import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { GOLogsInsightsResultField } from '@pagopa/go-aws/cloudwatch-logs/insights';
import { GOLogger } from '@pagopa/go-common/logging';

import { collectRunbookSteps, RunbookEngine, type RunbookExecutionResult } from '../../../../../engine/index.js';
import {
  type AwsAccountSelection,
  createTestServiceRegistry,
  SEND_ACCOUNTS,
} from '../../../../../toolkits/send/index.js';
import {
  fakeReader,
  prepareSelections,
  sendAccountsPort,
} from '../../../../../toolkits/send/accounts/__tests__/fixtures.js';
import { buildRunbook } from '../runbook.js';
import { treeNodeVars } from '../../../../../__tests__/helpers/treeNodeVars.js';

type Rows = ReadonlyArray<ReadonlyArray<GOLogsInsightsResultField>>;
const REQUEST_ID = 'fa3cf895-a2ae-46e6-9d44-d75bb2230d33';
const REPORT = `REPORT RequestId: ${REQUEST_ID}\tDuration: 3000.00 ms\tBilled Duration: 3434 ms\tMemory Size: 128 MB\tMax Memory Used: 96 MB\tStatus: timeout`;

function row(message: string): ReadonlyArray<GOLogsInsightsResultField> {
  return [
    { field: '@timestamp', value: '2026-10-20T01:00:43.912Z' },
    { field: '@requestId', value: REQUEST_ID },
    { field: '@message', value: message },
  ];
}

async function execute(
  errorRows: Rows,
  invocationRows: Rows,
): Promise<{
  result: RunbookExecutionResult;
  calls: { accountId: string; query: string }[];
}> {
  const calls: { accountId: string; query: string }[] = [];
  const reader = (accountId: string): ReturnType<typeof fakeReader> =>
    fakeReader({
      // eslint-disable-next-line @typescript-eslint/require-await
      async queryWithStatistics(_groups: ReadonlyArray<string>, query: string) {
        calls.push({ accountId, query });
        const rows = accountId === 'core' ? (query.includes("@message like 'ERROR'") ? errorRows : invocationRows) : [];
        return {
          rows,
          statistics: { bytesScanned: 1, recordsScanned: rows.length, recordsMatched: rows.length },
          queryExecutions: [],
        };
      },
    });
  const runbook = buildRunbook();
  const awsAccounts = sendAccountsPort({
    environment: 'prod',
    readers: { [SEND_ACCOUNTS.core]: reader('core'), [SEND_ACCOUNTS.confinfo]: reader('confinfo') },
  });
  await prepareSelections(
    awsAccounts,
    collectRunbookSteps(runbook).flatMap(
      (step) => (step as { accountSelections?(): ReadonlyArray<AwsAccountSelection> }).accountSelections?.() ?? [],
    ),
  );
  const result = await new RunbookEngine(new GOLogger()).execute(
    runbook,
    new Map([
      ['startTime', '2026-10-20T00:56:00.000Z'],
      ['endTime', '2026-10-20T01:06:00.000Z'],
    ]),
    createTestServiceRegistry({ awsAccounts }),
  );
  return { result, calls };
}

describe('DailyExport DynamoDB runbook', () => {
  it('finds a timeout REPORT in the core account', async () => {
    const { result, calls } = await execute([row(REPORT)], [row(REPORT)]);
    assert.strictEqual(result.status, 'completed');
    assert.strictEqual(treeNodeVars(result).get('lambdaErrorCategory'), 'timeout');
    assert.deepStrictEqual(
      result.detections.map(({ knownError }) => knownError.code),
      ['SEND_LAMBDA_LDEDDTLIEA_DAI-EXP-TIM'],
    );
    assert.deepStrictEqual(
      calls.map(({ accountId }) => accountId),
      ['core', 'confinfo', 'core'],
    );
    assert.ok(calls.slice(0, 2).every(({ query }) => query.includes('Status:\\s*timeout')));
    assert.ok(calls[2]?.query.includes(REQUEST_ID));
  });

  it('does not turn a retry and a later REPORT into automatic closure', async () => {
    const { result } = await execute(
      [row(REPORT)],
      [
        row(REPORT),
        row(`START RequestId: ${REQUEST_ID} Version: $LATEST`),
        row(`REPORT RequestId: ${REQUEST_ID}\tDuration: 1974.69 ms\tMemory Size: 128 MB\tMax Memory Used: 96 MB`),
        row(`END RequestId: ${REQUEST_ID}`),
      ],
    );
    assert.strictEqual(result.status, 'completed');
    assert.strictEqual(result.detections[0]?.knownError.analysis?.proposedStatus, 'IN_PROGRESS');
    assert.doesNotMatch(result.detections[0]?.knownError.analysis?.resolution ?? '', /recuper|retry|chius/i);
  });

  it('does not invent cases for generic application errors or missing logs', async () => {
    for (const errors of [
      [],
      [row('ERROR unknown application failure')],
      [row('ERROR downstream connection timed out')],
    ]) {
      const { result } = await execute(errors, []);
      assert.strictEqual(result.status, 'completed');
      assert.deepStrictEqual(result.detections, []);
    }
  });
});
