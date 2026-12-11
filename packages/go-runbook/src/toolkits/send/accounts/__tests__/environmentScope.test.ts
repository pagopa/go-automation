import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { parseAwsAccountDirectory } from '@pagopa/go-aws/profiles';

import type { AWSCloudWatchLogsQueryService } from '@pagopa/go-aws/cloudwatch-logs/insights';

import type { AccountLogGroup } from '../../../common/accounts/AccountLogGroup.js';
import type { AwsAccountSelection } from '../../../common/accounts/AwsAccountSelection.js';
import type { AwsAccountsPort } from '../../../common/services/ports/AwsAccountsPort.js';
import { AwsAccountError } from '../../../common/accounts/AwsAccountError.js';
import { accountSelectionOf } from '../../../common/accounts/accountLogGroups.js';
import { selectAwsAccounts } from '../../../common/accounts/selectAwsAccounts.js';
import { executeCloudWatchLogsQuery } from '../../../common/steps/aws/cloudwatch-logs/executeCloudWatchLogsQuery.js';
import type { OperationalContext } from '../../../common/services/OperationalContext.js';
import { createTestServiceRegistry } from '../../../common/testing/createTestServiceRegistry.js';
import { InMemoryAwsAccountsPort } from '../../../common/testing/InMemoryAwsAccountsPort.js';
import { EMPTY_RUNBOOK_READS } from '../../../../engine/reads/EMPTY_RUNBOOK_READS.js';
import { SEND_ACCOUNTS } from '../SEND_ACCOUNTS.js';
import {
  fakeReader,
  occurrenceIn,
  prepareSelections,
  SEND_ACCOUNT_IDS,
  SEND_REGION,
  sendAccountsPort,
} from './fixtures.js';

const DELIVERY: AccountLogGroup = { account: SEND_ACCOUNTS.core, name: '/aws/ecs/pn-delivery' };
const DATA_VAULT: AccountLogGroup = { account: SEND_ACCOUNTS.confinfo, name: '/aws/ecs/pn-data-vault-sep' };
const ACCESS: AccountLogGroup = { account: SEND_ACCOUNTS.core, name: { prod: 'access-prod', uat: 'access-uat' } };
const PROD_ONLY: AccountLogGroup = { account: SEND_ACCOUNTS.core, name: { prod: 'only-prod' } };
const INTEROP_ACCOUNT_ID = '000000000301';

const selection = (logGroup: AccountLogGroup): AwsAccountSelection => {
  const declared = accountSelectionOf('reader', [logGroup]);
  assert.ok(declared !== undefined);
  return declared;
};

function rejectsWith(code: string, port: AwsAccountsPort, declared: AwsAccountSelection): void {
  assert.throws(
    () => selectAwsAccounts(port, declared),
    (error: unknown) => error instanceof AwsAccountError && error.code === code,
  );
}

describe('SEND log groups read in their own account', () => {
  it('reads the core from an occurrence of the confinfo account, in the environment of the occurrence', () => {
    const port = sendAccountsPort(occurrenceIn(SEND_ACCOUNT_IDS.confinfoProd));
    assert.deepEqual(
      selectAwsAccounts(port, selection(DELIVERY)).map(({ accountId }) => accountId),
      [SEND_ACCOUNT_IDS.coreProd],
    );
    const uat = sendAccountsPort(occurrenceIn(SEND_ACCOUNT_IDS.coreUat));
    assert.deepEqual(
      selectAwsAccounts(uat, selection(DATA_VAULT)).map(({ accountId }) => accountId),
      [SEND_ACCOUNT_IDS.confinfoUat],
    );
  });

  it('selects only the account a log group uses in the environment, not the one of the other environment', () => {
    const port = sendAccountsPort(occurrenceIn(SEND_ACCOUNT_IDS.coreUat));
    const moved = selection({ account: { prod: SEND_ACCOUNTS.core, uat: SEND_ACCOUNTS.confinfo }, name: '/aws/ecs/x' });
    assert.deepEqual(
      selectAwsAccounts(port, moved).map(({ account }) => account),
      [SEND_ACCOUNTS.confinfo],
    );
  });

  it('refuses an environment the log group does not list, before reading', () => {
    rejectsWith(
      'AWS_ACCOUNT_ENVIRONMENT_NOT_ALLOWED',
      sendAccountsPort(occurrenceIn(SEND_ACCOUNT_IDS.coreUat)),
      selection(PROD_ONLY),
    );
  });

  it('refuses an occurrence of another product before reading', () => {
    const port = new InMemoryAwsAccountsPort({
      directory: parseAwsAccountDirectory([
        `send/core/prod=${SEND_ACCOUNT_IDS.coreProd}`,
        `send/confinfo/prod=${SEND_ACCOUNT_IDS.confinfoProd}`,
        `interop/core/prod=${INTEROP_ACCOUNT_ID}`,
      ]),
      region: SEND_REGION,
      ...occurrenceIn(INTEROP_ACCOUNT_ID),
    });
    rejectsWith('AWS_OCCURRENCE_ACCOUNT_MISMATCH', port, selection(DELIVERY));
  });

  it('reads the name of the environment with the reader of the account', async () => {
    const calls: { account: string; groups: ReadonlyArray<string> }[] = [];
    const reader = (account: string): AWSCloudWatchLogsQueryService =>
      fakeReader({
        async query(groups: ReadonlyArray<string>) {
          await Promise.resolve();
          calls.push({ account, groups });
          return [];
        },
      });
    const port = sendAccountsPort({
      ...occurrenceIn(SEND_ACCOUNT_IDS.confinfoUat),
      readers: { [SEND_ACCOUNTS.core]: reader('core'), [SEND_ACCOUNTS.confinfo]: reader('confinfo') },
    });
    await prepareSelections(port, [selection(ACCESS), selection(DATA_VAULT)]);
    const context: OperationalContext = {
      executionId: 'test',
      startedAt: new Date(),
      vars: new Map(),
      params: new Map(),
      stepResults: new Map(),
      recoveredErrors: [],
      reads: EMPTY_RUNBOOK_READS,
      services: createTestServiceRegistry({ awsAccounts: port }),
    };
    const range = { start: new Date('2026-12-10T10:00:00Z'), end: new Date('2026-12-10T10:10:00Z') };
    await executeCloudWatchLogsQuery(context, [ACCESS], 'fields @message', range, {});
    await executeCloudWatchLogsQuery(context, [DATA_VAULT], 'fields @message', range, {});
    assert.deepEqual(calls, [
      { account: 'core', groups: ['access-uat'] },
      { account: 'confinfo', groups: ['/aws/ecs/pn-data-vault-sep'] },
    ]);
    await assert.rejects(executeCloudWatchLogsQuery(context, [ACCESS, DATA_VAULT], 'q', range, {}), /one AWS account/);
    await assert.rejects(executeCloudWatchLogsQuery(context, ['/aws/ecs/x', ACCESS], 'q', range, {}), /mixes/);
  });
});
