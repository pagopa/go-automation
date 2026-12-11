import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import type { AWSCloudWatchLogsQueryService } from '@pagopa/go-aws/cloudwatch-logs/insights';
import { GOLogger } from '@pagopa/go-common/logging';
import { classifyRunbookOutcome } from '@pagopa/go-runbook/output';
import { executeRunbookForOccurrence } from '@pagopa/go-runbook/runtime';
import { parseAwsAccountDirectory } from '@pagopa/go-aws/profiles';
import {
  type AwsAccountsPort,
  createTestServiceRegistry,
  InMemoryAwsAccountsPort,
} from '@pagopa/go-runbook/toolkits/common';

import { QueryRecorder } from '../QueryRecorder.js';
import { OCCURRENCE_SCOPE } from '../queryIdentity.js';
import { RecordingAccountsPort } from '../RecordingAccountsPort.js';
import { RecordingLogsService } from '../RecordingLogsService.js';
import { ReplayBook } from '../ReplayBook.js';
import { ReplayLogsService } from '../ReplayLogsService.js';

const OCCURRENCE = {
  alarmName: 'pn-delivery-B2B-ApiGwAlarm',
  firedAt: '2026-01-01T10:00:00.000Z',
  awsAccountId: '000000000000',
  region: 'eu-south-1',
  awsProfiles: ['test'],
};

function emptyLogs(): AWSCloudWatchLogsQueryService {
  const service: AWSCloudWatchLogsQueryService = {
    forTarget: () => service,
    forExecution: () => service,
    getConfiguredSources: () => [],
    query: async () => Promise.resolve([]),
    queryWithStatistics: async () =>
      Promise.resolve({
        rows: [],
        statistics: { bytesScanned: 0, recordsScanned: 0, recordsMatched: 0 },
        queryExecutions: [],
      }),
  };
  return service;
}

const DIRECTORY = parseAwsAccountDirectory(['send/core/prod=000000000000', 'send/confinfo/prod=123456789012']);

/** The account port of the occurrence, each logical account read through its reader. */
function accounts(readers: Readonly<Record<string, AWSCloudWatchLogsQueryService>>): InMemoryAwsAccountsPort {
  return new InMemoryAwsAccountsPort({
    directory: DIRECTORY,
    region: OCCURRENCE.region,
    occurrence: { accountId: OCCURRENCE.awsAccountId, region: OCCURRENCE.region },
    readers,
  });
}

async function recording(logs: AWSCloudWatchLogsQueryService, recorder: QueryRecorder): Promise<string> {
  return run(
    new RecordingLogsService(logs, OCCURRENCE_SCOPE, recorder),
    new RecordingAccountsPort(
      accounts({ 'send/core': logs, 'send/confinfo': logs }),
      recorder,
      (inner, scope, sink) => new RecordingLogsService(inner, scope, sink),
    ),
  );
}

async function replay(book: ReplayBook): Promise<string> {
  return run(
    new ReplayLogsService(book, OCCURRENCE_SCOPE),
    accounts(
      Object.fromEntries(
        ['send/core', 'send/confinfo'].map((account) => [account, new ReplayLogsService(book, `account:${account}`)]),
      ),
    ),
  );
}

async function run(cloudWatchLogs: AWSCloudWatchLogsQueryService, awsAccounts: AwsAccountsPort): Promise<string> {
  const output = await executeRunbookForOccurrence(
    { services: createTestServiceRegistry({ cloudWatchLogs, awsAccounts }), logger: new GOLogger() },
    OCCURRENCE,
  );
  const check = classifyRunbookOutcome(output);
  return `${check.status} ${check.matchedKnownErrorCodes.join(',')}`;
}

describe('replay of a catalog runbook', () => {
  it('makes the same reads as the recorded run, so every read finds its answer', async () => {
    const recorder = new QueryRecorder();
    recorder.startOccurrence('ev-1');
    const recorded = await recording(emptyLogs(), recorder);
    assert.ok(recorder.queries.length > 0);
    assert.ok(recorder.queries.every(({ scope }) => scope.startsWith('account:send/core')));

    const book = new ReplayBook(recorder.queries, recorder.sources);
    const replayed = await replay(book);
    assert.deepEqual(book.missing, []);
    assert.equal(replayed, recorded);
  });

  it('classifies a failed read as the recorded run did, after the recording went through JSON', async () => {
    const recorder = new QueryRecorder();
    recorder.startOccurrence('ev-1');
    const recorded = await recording(failingLogs(), recorder);
    assert.match(recorded, /^CONFIG-ERROR/);

    const stored = JSON.parse(JSON.stringify(recorder.queries)) as typeof recorder.queries;
    const replayed = await replay(new ReplayBook(stored, recorder.sources));
    assert.equal(replayed, recorded);
  });
});

function failingLogs(): AWSCloudWatchLogsQueryService {
  const service: AWSCloudWatchLogsQueryService = {
    ...emptyLogs(),
    forTarget: () => service,
    forExecution: () => service,
    queryWithStatistics: async (logGroups) =>
      Promise.resolve({
        rows: [],
        statistics: { bytesScanned: 0, recordsScanned: 0, recordsMatched: 0 },
        queryExecutions: [],
        failedReads: [{ logGroups, error: new Error('CloudWatch Logs StartQuery log group not found') }],
      }),
  };
  return service;
}
