import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { computeRunbookTimeRange } from '../../../../../runtime/index.js';
import { executeWithLogs } from '../../../../../__tests__/helpers/executeWithLogs.js';
import { logRow } from '../../../../../__tests__/helpers/logRow.js';
import type { RunbookLogsExecution } from '../../../../../__tests__/helpers/RunbookLogsExecution.js';
import { buildRunbook } from '../runbook.js';

const ALARM_DATETIME = '2026-12-16T10:37:31.791Z';
const CONSUMER = '[Consumer clientId=consumer-pn-kafka-bridge-prod-18, groupId=pn-kafka-bridge-prod]';
const PREFIX = 'SEND_SERVICE_PKBEFLA_';

/** The message of a payment event that lacks `field`. */
function invalidPayload(eventId: string, field: string): string {
  return (
    `[${eventId}] Payload received is not valid: [ConstraintViolationImpl{interpolatedMessage='must not be null', ` +
    `propertyPath=${field}, rootBeanClass=class it.pagopa.pn.kafka.bridge.model.PagoPaPaymentMessage, ` +
    "messageTemplate='{jakarta.validation.constraints.NotNull.message}'}]"
  );
}

const REAL_MESSAGES: ReadonlyArray<readonly [code: string, message: string]> = [
  [
    'OFF-COM-UNE-SER-ERR',
    `${CONSUMER} Offset commit failed on partition sc-contracts-17 at offset 15749: The server experienced an unexpected error when processing the request.`,
  ],
  [
    'OFF-COM-UNE-SER-ERR',
    `${CONSUMER} Offset commit failed on partition sc-delegations-1 at offset 13186: The server experienced an unexpected error when processing the request.`,
  ],
  [
    'OFF-COM-POL-NOT-SAT',
    `${CONSUMER} Offset commit failed on partition sc-contracts-11 at offset 13300: Request parameters do not satisfy the configured policy.`,
  ],
  [
    'LEA-GRO-REB',
    "[Consumer clientId=consumer-pn-kafka-bridge-payments-5, groupId=pn-kafka-bridge-payments] LeaveGroup request with Generation{generationId=93493536, memberId='example.servicebus.windows.net:c:pn-kafka-bridge-payments:I:consumer-pn-kafka-bridge-payments-5', protocol='range'} failed with error: The group is rebalancing, so a rejoin is needed.",
  ],
  [
    'PAY-REC-DES',
    'Error deserializing payment record from topic nodo-dei-pagamenti-biz-evt-send partition 18 at offset 1034 (InvalidFormatException)',
  ],
  ['PAY-PAY-NOT-VAL', invalidPayload('abc4501f-2665-4d5f-a68d-1dbd02a3e65c', 'noticeNumber')],
  ['PAY-PAY-NOT-VAL', invalidPayload('null', 'id')],
];

/** Runs the runbook over the window of one occurrence whose every query returns `messages`. */
async function execute(messages: ReadonlyArray<string>): Promise<RunbookLogsExecution> {
  const runbook = buildRunbook();
  const { startTime, endTime } = computeRunbookTimeRange(runbook, { kind: 'single', at: ALARM_DATETIME });
  return executeWithLogs(
    runbook,
    { alarmName: runbook.metadata.id, alarmDatetime: ALARM_DATETIME, startTime, endTime },
    () =>
      messages.map((message) =>
        logRow({
          '@timestamp': ALARM_DATETIME,
          level: 'ERROR',
          message,
          '@message': JSON.stringify({ message, level: 'ERROR' }),
        }),
      ),
  );
}

describe('pn-kafka-bridge known errors', () => {
  for (const [code, message] of REAL_MESSAGES) {
    it(`recognizes ${code}: ${message.slice(0, 60)}`, async () => {
      assert.deepStrictEqual((await execute([message])).matchedIds, [`${PREFIX}${code}`]);
    });
  }

  it('reports an invalid payment event beside the ignorable messages of the Kafka SDK', async () => {
    const { matchedIds } = await execute([REAL_MESSAGES[0]![1], invalidPayload('null', 'id')]); // Safe: fixed table
    assert.deepStrictEqual(matchedIds, [`${PREFIX}OFF-COM-UNE-SER-ERR`, `${PREFIX}PAY-PAY-NOT-VAL`]);
  });

  it('leaves the other errors to the unknown error', async () => {
    for (const message of [
      `${CONSUMER} Offset commit failed on partition sc-contracts-17 at offset 15749: Not authorized.`,
      'Error deserializing payment record from topic nodo-dei-pagamenti-biz-evt-send partition 18 at offset 1034 (JsonParseException)',
    ]) {
      assert.deepStrictEqual((await execute([message])).matchedIds, [], message);
    }
  });

  it('reads one row per distinct message', async () => {
    const { queries } = await execute([]);
    assert.match(queries[0]?.query ?? '', /dedup message/);
  });
});
