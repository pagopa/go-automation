import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { GOLogsInsightsResultField } from '@pagopa/go-aws/cloudwatch-logs/insights';

import { collectRunbookSteps } from '../../../../../engine/index.js';
import type { LogTarget } from '../../../../../toolkits/common/accounts/LogTarget.js';
import { resolveAccountLogGroup } from '../../../../../toolkits/common/accounts/accountLogGroups.js';
import { SEND_ACCOUNTS } from '../../../../../toolkits/send/index.js';
import { executeWithLogs } from '../../../../../__tests__/helpers/executeWithLogs.js';
import { logGroupIn } from '../../../../../__tests__/helpers/logGroupIn.js';
import { DELIVERY_API_GW_EXECUTION_LOG_GROUP } from '../../../shared/DELIVERY_API_GW_EXECUTION_LOG_GROUP.js';
import { buildRunbook } from '../runbook.js';
import { API_GW_LOG_GROUP, B2B_API_GW_EXECUTION_LOG_GROUP } from '../knownServices.js';

const REQUEST = '42e21ca4-bb03-4597-9af8-e80691ca0d80';
const INVOCATION_503 = `(${REQUEST}) Lambda invocation failed with status: 503. Lambda request id: 12345678-1234-1234-1234-123456789012`;
const row = (values: Record<string, string>): GOLogsInsightsResultField[] =>
  Object.entries(values).map(([field, value]) => ({ field, value }));
const ACCESS_503 = row({
  requestId: REQUEST,
  status: '503',
  errorMessage: 'Internal server error',
  authorizerStatus: '200',
  httpMethod: 'GET',
  path: '/delivery/v2.6/notifications/sent/IUN',
  xrayTraceId: 'Root=1-6ad0dd73-32533ff75fc4602939265354',
});

async function detect(executionGroup: string): Promise<ReadonlyArray<string>> {
  const { matchedIds } = await executeWithLogs(
    buildRunbook(),
    { startTime: '2026-10-15T14:00:18Z', endTime: '2026-10-15T14:10:19Z' },
    (_query, [group = '']) => {
      if (group === logGroupIn(API_GW_LOG_GROUP)) return [ACCESS_503];
      if (group === executionGroup) return [row({ '@message': INVOCATION_503 })];
      return [];
    },
  );
  return matchedIds;
}

describe('pn-delivery-B2B execution log group', () => {
  it('reads the execution log of the B2B API in the SEND core account, in prod and in UAT', () => {
    assert.deepEqual(resolveAccountLogGroup(B2B_API_GW_EXECUTION_LOG_GROUP, 'prod'), {
      account: SEND_ACCOUNTS.core,
      name: 'API-Gateway-Execution-Logs_0moee7vwh8/unique',
    });
    assert.deepEqual(resolveAccountLogGroup(B2B_API_GW_EXECUTION_LOG_GROUP, 'uat'), {
      account: SEND_ACCOUNTS.core,
      name: 'API-Gateway-Execution-Logs_ybm6x73l0l/unique',
    });
    const step = collectRunbookSteps(buildRunbook()).find(({ id }) => id === 'query-api-gw-execution-logs') as
      { logTargets(): ReadonlyArray<LogTarget> } | undefined;
    assert.deepEqual(
      step?.logTargets().map(({ logGroup }) => logGroup),
      [B2B_API_GW_EXECUTION_LOG_GROUP],
    );
  });

  it('recognises the Lambda invocation 503 only from the execution log of the B2B API', async () => {
    assert.deepEqual(await detect(logGroupIn(B2B_API_GW_EXECUTION_LOG_GROUP)), ['SEND_APIGW_PDB2BAGA_API-LAM-INV-503']);
    assert.ok(
      !(await detect(logGroupIn(DELIVERY_API_GW_EXECUTION_LOG_GROUP))).includes('SEND_APIGW_PDB2BAGA_API-LAM-INV-503'),
    );
  });
});
