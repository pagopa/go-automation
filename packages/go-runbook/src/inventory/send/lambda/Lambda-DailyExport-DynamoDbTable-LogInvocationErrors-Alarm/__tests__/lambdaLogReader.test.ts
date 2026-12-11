import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { GOLogsInsightsResultField } from '@pagopa/go-aws/cloudwatch-logs/insights';

import {
  awsLogicalAccountName,
  createTestServiceRegistry,
  lambda,
  SEND_ACCOUNTS,
} from '../../../../../toolkits/send/index.js';
import { LAMBDA_LOG_READER } from '../lambdaLogReader.js';
import type { OperationalContext } from '../../../../../toolkits/common/services/OperationalContext.js';
import {
  fakeReader,
  prepareSelections,
  sendAccountsPort,
} from '../../../../../toolkits/send/accounts/__tests__/fixtures.js';
import { EMPTY_RUNBOOK_READS } from '../../../../../engine/reads/EMPTY_RUNBOOK_READS.js';

interface QueryCall {
  readonly account: string;
  readonly groups: ReadonlyArray<string>;
}

const LOG_GROUP = '/aws/lambda/Lambda-DailyExport-DynamoDbTable';

function errorScan(): lambda.QueryLambdaAcrossAccountsStep {
  return new lambda.QueryLambdaAcrossAccountsStep({ ...LAMBDA_LOG_READER, queryKind: 'errors' });
}

function accountReader(account: string, calls: QueryCall[]): ReturnType<typeof fakeReader> {
  return fakeReader({
    // eslint-disable-next-line @typescript-eslint/require-await
    async queryWithStatistics(groups: ReadonlyArray<string>) {
      calls.push({ account, groups });
      const rows: ReadonlyArray<ReadonlyArray<GOLogsInsightsResultField>> = [
        [
          { field: '@timestamp', value: '2026-10-20T01:00:00.000Z' },
          { field: '@message', value: `${account} ERROR` },
        ],
      ];
      const statistics = { bytesScanned: 1, recordsScanned: 1, recordsMatched: 1 };
      return {
        rows,
        statistics,
        queryExecutions: [{ queryId: account, profile: account, logGroups: groups, statistics }],
      };
    },
  });
}

async function context(environment: string, calls: QueryCall[]): Promise<OperationalContext> {
  const awsAccounts = sendAccountsPort({
    environment,
    readers: Object.fromEntries(
      [SEND_ACCOUNTS.core, SEND_ACCOUNTS.confinfo].map((account) => [
        account,
        accountReader(awsLogicalAccountName(account), calls),
      ]),
    ),
  });
  await prepareSelections(awsAccounts, errorScan().accountSelections());
  return {
    executionId: 'daily-export-test',
    startedAt: new Date('2026-10-20T01:00:00.000Z'),
    stepResults: new Map(),
    vars: new Map(),
    params: new Map([
      ['startTime', '2026-10-20T00:56:00Z'],
      ['endTime', '2026-10-20T01:06:00Z'],
    ]),
    services: createTestServiceRegistry({ awsAccounts }),
    recoveredErrors: [],
    reads: EMPTY_RUNBOOK_READS,
  };
}

describe('DailyExport reads core and confinfo', () => {
  it('declares the SEND core and confinfo accounts and its log group', () => {
    const selection = {
      subject: 'Lambda-DailyExport-DynamoDbTable',
      accounts: ['send/core', 'send/confinfo'],
      scope: 'every-account',
    };
    assert.deepStrictEqual(errorScan().accountSelections(), [selection]);
    assert.deepStrictEqual(errorScan().logTargets(), [{ logGroup: LOG_GROUP, selection }]);
  });

  it('reads both accounts of the execution environment, never the configured profiles', async () => {
    for (const environment of ['prod', 'uat']) {
      const calls: QueryCall[] = [];
      const result = await errorScan().execute(await context(environment, calls));
      assert.strictEqual(result.success, true);
      assert.deepStrictEqual(calls, [
        { account: 'core', groups: [LOG_GROUP] },
        { account: 'confinfo', groups: [LOG_GROUP] },
      ]);
      assert.deepStrictEqual(result.vars, {
        dailyExportSourcesChecked: 'core,confinfo',
        dailyExportErrorLogCount: '2',
      });
    }
  });
});
