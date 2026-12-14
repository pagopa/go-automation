import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import type { AwsAccountsPort, AwsLogicalAccount } from '@pagopa/go-runbook/toolkits/common';

import { QueryRecorder } from '../QueryRecorder.js';
import { RecordingAccountsPort } from '../RecordingAccountsPort.js';
import { RecordingLogsService } from '../RecordingLogsService.js';
import { fakeLogs, WINDOW } from './fakeLogs.js';

function fakePort(bound: string[]): AwsAccountsPort {
  const { service } = fakeLogs();
  const port: AwsAccountsPort = {
    environment: () => 'prod',
    hasOccurrence: () => true,
    resolve: (account) => ({ account, environment: 'prod', accountId: '000000000000', region: 'eu-south-1' }),
    accountOfOccurrence: (accounts) => accounts[0],
    isOccurrenceOf: () => true,
    prepare: async () => Promise.resolve(),
    cloudWatchLogsFor: () => service,
    resolvedAccounts: () => [],
    bindToOccurrence: (occurrence) => {
      bound.push(occurrence.accountId);
      return port;
    },
  };
  return port;
}

describe('RecordingAccountsPort', () => {
  it('delegates to the port and records the reads of each logical account, also after binding', async () => {
    const recorder = new QueryRecorder();
    const bound: string[] = [];
    const port = new RecordingAccountsPort(
      fakePort(bound),
      recorder,
      (inner, scope, sink) => new RecordingLogsService(inner, scope, sink),
    );
    const account = 'send/confinfo' as AwsLogicalAccount;
    const occurrencePort = port.bindToOccurrence(
      { accountId: '123456789012', region: 'eu-south-1' },
      undefined as never,
    );
    assert.equal(occurrencePort.environment(), 'prod');
    assert.equal(occurrencePort.resolve(account).accountId, '000000000000');
    await occurrencePort.cloudWatchLogsFor(account).queryWithStatistics(['g'], 'fields 1', WINDOW);
    assert.deepEqual(bound, ['123456789012']);
    assert.deepEqual(
      recorder.queries.map((query) => query.scope),
      ['account:send/confinfo'],
    );
  });
});
