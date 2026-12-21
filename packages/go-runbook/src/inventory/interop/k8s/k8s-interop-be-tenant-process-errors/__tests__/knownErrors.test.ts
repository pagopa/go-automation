import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { K8S_INTEROP_BE_TENANT_PROCESS_ERRORS_ALARM as alarm } from '../alarmDefinition.js';
import { buildRunbook } from '../runbook.js';
import type { RunbookLogsExecution } from '../../../../../__tests__/helpers/RunbookLogsExecution.js';
import { executeAlarmWithLogs, interopPodResponder } from '../../../shared/__tests__/helpers/runbookExecution.js';

const DUPLICATE_EVENT = 'INTEROP_K8S_K8IBTPE_DUP-EVE-STR-VER';
const PUBLIC_KEY = 'INTEROP_K8S_K8IBTPE_PUB-KEY-TOK-VER';
const CLOSED_CONNECTION = 'INTEROP_K8S_K8IBTPE_CLO-CON-SEN-MES';
const ADMINISTRATOR_COMMAND = 'INTEROP_K8S_K8IBTPE_CON-TER-BY-ADM';
const LOCK_TIMEOUT = 'INTEROP_K8S_K8IBTPE_KAF-LOC-TIM';
const INVALID_JSON = 'INTEROP_K8S_K8IBTPE_INV-JSO-PRO-NAM';
const HEARTBEAT_UNKNOWN_MEMBER = 'INTEROP_K8S_K8IBTPE_KAF-HEA-UNK-MEM';
const CONTENT_AFTER_JSON = 'INTEROP_K8S_K8IBTPE_UNE-CON-AFT-JSO';

// Real rows of tenant-process; the broker host and the identifiers are synthetic.
const BROKER = 'b-3.kafka.example.internal:9098';
const ROWS = {
  duplicateEvent:
    '2026-06-16T10:12:04.511Z ERROR [tenant-process] - [CID=cid-1] - errors: 005-9991, Unexpected error - original error: Error: Error creating event: error: duplicate key value violates unique constraint "events_stream_id_version_key"',
  publicKey:
    '2026-11-26T11:29:55.272Z ERROR [tenant-process] - [CID=202611260930-ste] [SPANID=a656d6a6-6181-40a4-9061-a1ea1b721cea] Error getting public key',
  closedConnection: '2026-12-16T02:11:26.814Z ERROR -  Failed to send messages: Closed connection',
  administratorCommand:
    'ERROR - Error uncaughtException intercepted; Error detail: error: terminating connection due to administrator command',
  lockTimeout: `2026-11-06T06:43:27.048Z ERROR -  KafkaJSLockTimeout: Timeout while acquiring lock (19 waiting locks): "connect to broker ${BROKER}"`,
  bareLockTimeout: `2026-12-09T10:02:11.210Z ERROR -  Timeout while acquiring lock (1 waiting locks): "connect to broker ${BROKER}"`,
  invalidJson: "ERROR - Error in request: Expected property name or '}' in JSON at position 43",
  heartbeatUnknownMember:
    'ERROR -  Response Heartbeat(key: 12, version: 3) - The coordinator is not aware of this member',
  contentAfterJson:
    '2026-11-26T08:06:48.876Z ERROR -  Error in request: Unexpected non-whitespace character after JSON at position 845',
};

async function run(
  environment: string,
  messages: ReadonlyArray<string>,
  trackerMessages: ReadonlyArray<string> = [],
): Promise<RunbookLogsExecution> {
  return executeAlarmWithLogs(
    buildRunbook(),
    `${alarm.runbookKey}-${environment}`,
    interopPodResponder({
      podApp: alarm.podApp,
      messages,
      ...(trackerMessages.length === 0 ? {} : { cid: 'traced-cid', trackerMessages }),
    }),
  );
}

describe('tenant-process known errors', () => {
  const everywhere: ReadonlyArray<readonly [string, string]> = [
    [DUPLICATE_EVENT, ROWS.duplicateEvent],
    [PUBLIC_KEY, ROWS.publicKey],
    [CLOSED_CONNECTION, ROWS.closedConnection],
    [ADMINISTRATOR_COMMAND, ROWS.administratorCommand],
    [LOCK_TIMEOUT, ROWS.lockTimeout],
  ];
  for (const [code, row] of everywhere) {
    it(`recognizes ${code} in every environment`, async () => {
      for (const environment of ['prod', 'att', 'test']) {
        assert.deepStrictEqual((await run(environment, [row])).matchedIds, [code]);
      }
    });
  }

  it('recognizes the lock timeout without the KafkaJS prefix, as on 09/12/2026', async () => {
    assert.deepStrictEqual((await run('prod', [ROWS.bareLockTimeout])).matchedIds, [LOCK_TIMEOUT]);
  });

  it('recognizes the restricted cases only in the environment of their reports', async () => {
    const restricted: ReadonlyArray<readonly [string, string, string]> = [
      [INVALID_JSON, ROWS.invalidJson, 'test'],
      [CONTENT_AFTER_JSON, ROWS.contentAfterJson, 'prod'],
      [HEARTBEAT_UNKNOWN_MEMBER, ROWS.heartbeatUnknownMember, 'prod'],
    ];
    for (const [code, row, documented] of restricted) {
      for (const environment of ['prod', 'att', 'test']) {
        const expected = environment === documented ? [code] : [];
        assert.deepStrictEqual((await run(environment, [row])).matchedIds, expected, `${code} in ${environment}`);
      }
    }
  });

  it('does not take the evidence of another pod from the CID trace', async () => {
    const result = await run(
      'prod',
      ['ERROR [tenant-process] - [CID=traced-cid] Unexpected error'],
      [ROWS.duplicateEvent, ROWS.closedConnection],
    );
    assert.deepStrictEqual(result.matchedIds, []);
  });

  it('leaves the undocumented neighbours unknown', async () => {
    const result = await run('prod', [
      'ERROR -  Failed to send messages: Connection error: connect ECONNREFUSED 192.0.2.10:9098',
      'ERROR -  Response OffsetCommit(key: 8, version: 5) - The coordinator is not aware of this member',
      'WARN [tenant-process] - [CID=cid-1] Token verification failed: JsonWebTokenError: error in secret or public key callback: Error getting signing key',
      'ERROR - duplicate key value violates unique constraint "another_constraint"',
      'ERROR -  Failed to send messages: Connection timeout',
      'ERROR [tenant-process] - [CID=cid-1] - errors: 005-9991, Unexpected error - original error: Error: Error creating event: error: duplicate key value violates unique constraint "archived_events_stream_id_version_key"',
      'ERROR [tenant-process] - [CID=cid-1] - errors: 005-9991, Unexpected error - original error: Error: Error creating event: error: duplicate key value violates unique constraint "events_stream_id_version_key_backup"',
    ]);
    assert.deepStrictEqual(result.matchedIds, []);
  });
});
