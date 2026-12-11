import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  cidTrackerRows,
  executeAlarmWithLogs,
  isCidTrackerQuery,
} from '../../../shared/__tests__/helpers/runbookExecution.js';
import type { LogRows } from '../../../../../__tests__/helpers/LogRows.js';
import type { RunbookLogsExecution } from '../../../../../__tests__/helpers/RunbookLogsExecution.js';
import { INTEROP_API_1_0_5XX_ALARM as alarm } from '../alarmDefinition.js';
import { buildRunbook } from '../runbook.js';

function row(fields: Readonly<Record<string, string>>): LogRows[number] {
  return Object.entries(fields).map(([field, value]) => ({ field, value }));
}

/** A line of the production application logs, as CloudWatch returns it in `@message`. */
function logLine(level: 'ERROR' | 'WARN', service: string, cid: string, text: string): string {
  return JSON.stringify({
    log: `2026-12-05T12:32:13.022Z ${level} [${service}] - [CID=${cid}] [SPANID=d815e95c-0674-4eb9-915d-e60df9a4162a] ${text}`,
    pod_app: `interop-be-${service}`,
    pod_namespace: 'prod',
    stream: level === 'ERROR' ? 'stderr' : 'stdout',
  });
}

const UNEXPECTED =
  '- title: Unexpected error - detail: Unexpected error - errors: 009-9991, Unexpected error - original error:';

async function run(scenario: {
  readonly environment?: string;
  readonly access?: LogRows;
  readonly application?: LogRows;
  readonly tracker?: LogRows;
}): Promise<RunbookLogsExecution> {
  return executeAlarmWithLogs(
    buildRunbook(),
    `interop-api-1.0-${scenario.environment ?? 'prod'}-apigw-5xx`,
    (query, groups) => {
      if (groups[0]?.startsWith('amazon-apigateway') === true) {
        return scenario.access ?? [row({ count: '1', status: '500', integrationStatus: '500', integrationError: '-' })];
      }
      return isCidTrackerQuery(query) ? cidTrackerRows(query, scenario.tracker ?? []) : (scenario.application ?? []);
    },
  );
}

async function matchedForApplicationLine(message: string): Promise<ReadonlyArray<string>> {
  return (await run({ application: [row({ '@message': message, pod_app: alarm.serviceName })] })).matchedIds;
}

describe('INTEROP API 1.0 5xx known errors', () => {
  it('recognizes the API Gateway timeout only in the access log', async () => {
    const timeout = 'Execution failed due to a timeout error';
    const access = [
      row({
        count: '1',
        status: '504',
        integrationStatus: '-',
        integrationError: timeout,
        httpMethod: 'GET',
        requestPath: '/1.0/keys/-lYKqloWsDIGmyG8TXMNn4kT1V6kAJYkFR1f03hKpEw',
      }),
    ];
    assert.deepStrictEqual((await run({ access })).matchedIds, ['INTEROP_APIGW_IA10PA5_API-TIM']);
    assert.deepStrictEqual(await matchedForApplicationLine(timeout), []);
  });

  it('recognizes the 504 of the backend only when API Gateway logged no integration error', async () => {
    const backend504 = [
      row({
        count: '1',
        status: '504',
        integrationStatus: '504',
        integrationError: '-',
        httpMethod: 'GET',
        requestPath: '/1.0/events/keys',
        sourceIp: '93.43.119.4',
      }),
    ];
    const gatewayTimeout = [
      row({
        count: '1',
        status: '504',
        integrationStatus: '-',
        integrationError: 'Execution failed due to a timeout error',
        httpMethod: 'GET',
        requestPath: '/1.0/events/keys',
        sourceIp: '93.43.119.4',
      }),
    ];
    assert.deepStrictEqual((await run({ environment: 'att', access: backend504 })).matchedIds, [
      'INTEROP_APIGW_IA10PA5_BAC-INT-TIM-504',
    ]);
    assert.deepStrictEqual((await run({ environment: 'att', access: gatewayTimeout })).matchedIds, [
      'INTEROP_APIGW_IA10PA5_API-TIM',
    ]);
  });

  it('recognizes the socket hang up of interop-be-api-gateway towards purpose-process', async () => {
    const message = JSON.stringify({
      log:
        '2026-12-10T17:31:50.859Z ERROR [api-gateway] - [CID=98b34d05-8470-4bad-a5fd-9a5e445f99a2] ' +
        `[SPANID=7879f568-d849-4fde-96fc-0607276348b8] ${UNEXPECTED} Error: socket hang up`,
      pod_app: 'interop-be-api-gateway',
      pod_namespace: 'prod',
      stream: 'stderr',
    });
    assert.deepStrictEqual(await matchedForApplicationLine(message), ['INTEROP_APIGW_IA10PA5_SOC-HAN-UP']);
  });

  it('recognizes the network error of interop-be-api-gateway', async () => {
    const message = JSON.stringify({
      log:
        '2026-10-27T16:50:41.945Z ERROR [api-gateway] - [CID=1b265432-3c3c-4191-8f6b-945022dc046f] ' +
        `[SPANID=aefb82b2-ba9b-4068-b703-09d1d86a5a67] ${UNEXPECTED} Error: read ECONNRESET`,
      pod_app: 'interop-be-api-gateway',
      pod_namespace: 'prod',
      stream: 'stderr',
    });
    assert.deepStrictEqual(await matchedForApplicationLine(message), ['INTEROP_APIGW_IA10PA5_NET-ERR']);
  });

  it('recognizes the expired token', async () => {
    const message = JSON.stringify({
      log:
        '2026-12-10T22:24:16.207Z WARN [api-gateway] - [CID=9a4e2345-76c7-4f0e-b10e-15964d87ef3a] ' +
        '[SPANID=b5447e67-4a9a-4945-afe9-10fbb228b5e0] Token verification failed: TokenExpiredError: jwt expired',
      pod_app: 'interop-be-api-gateway',
      pod_namespace: 'prod',
      stream: 'stdout',
    });
    assert.deepStrictEqual(await matchedForApplicationLine(message), ['INTEROP_APIGW_IA10PA5_TOK-EXP']);
  });

  it('recognizes the validation error on the name, with the quotes escaped by the JSON log', async () => {
    const message = logLine('ERROR', 'api-gateway', 'name-cid', `${UNEXPECTED} Validation error: Invalid at "name"`);
    assert.deepStrictEqual(await matchedForApplicationLine(message), ['INTEROP_APIGW_IA10PA5_VAL-ERR-INV-NAM']);
  });

  it('traces the Kafka lock timeout of agreement-process through the CID of the failed request', async () => {
    const cid = '71983662-df78-459a-b955-86402eda3478';
    const { matchedIds } = await run({
      application: [
        row({ '@message': logLine('ERROR', 'api-gateway', cid, 'request failed'), pod_app: alarm.serviceName }),
      ],
      tracker: [
        row({
          '@message': JSON.stringify({
            log:
              `2026-12-05T14:21:05.860Z WARN [agreement-process] - [CID=${cid}] ` +
              '[SPANID=7a2b91be-bfb7-4de8-8c53-6b375836d13f] Initializing fallback SQS for application auditing end ' +
              'middleware. Error: KafkaJSLockTimeout: Timeout while acquiring lock (2 waiting locks): ' +
              '"connect to broker b-1.interopplatformevents.gfkljw.c4.kafka.eu-south-1.amazonaws.com:9098"',
            pod_app: 'interop-be-agreement-process',
            pod_namespace: 'prod',
            stream: 'stdout',
          }),
          pod_app: 'interop-be-agreement-process',
        }),
      ],
    });
    assert.deepStrictEqual(matchedIds, ['INTEROP_APIGW_IA10PA5_KAF-LOC-TIM']);
  });

  it('finds the WARN 401 of the token verification, which the error scan alone would miss', async () => {
    const warn = JSON.stringify({
      log:
        '2026-12-05T12:32:13.022Z WARN [api-gateway] - [CID=f64a4454-454b-4a7d-b4b4-9bce0d109593] ' +
        `[SPANID=d815e95c-0674-4eb9-915d-e60df9a4162a] ${UNEXPECTED} Token verification failed - status 401`,
      pod_app: 'interop-be-api-gateway',
      pod_namespace: 'prod',
      stream: 'stdout',
    });
    const publicKey = JSON.stringify({
      log:
        '2026-11-05T22:46:00.258Z ERROR [api-gateway] - [CID=77a4d8d4-6934-4078-9086-0f6f33376a3a] ' +
        '[SPANID=671870e9-d794-4a4f-99b4-3c19a37fc928] Error getting public key',
      pod_app: 'interop-be-api-gateway',
      pod_namespace: 'prod',
      stream: 'stderr',
    });
    const execution = await run({ application: [row({ '@message': warn, pod_app: alarm.serviceName })] });
    assert.match(execution.queries[1]?.query ?? '', /@message like \/errors: 009\\-9991\//u);
    assert.deepStrictEqual(execution.matchedIds, ['INTEROP_APIGW_IA10PA5_ERR-GET-PUB-KEY']);
    assert.deepStrictEqual(await matchedForApplicationLine(publicKey), ['INTEROP_APIGW_IA10PA5_ERR-GET-PUB-KEY']);
  });
});
