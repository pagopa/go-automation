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

  it('recognizes the 503 of the backend and the connection reset of API Gateway in the access log', async () => {
    const access = (status: string, integrationStatus: string, integrationError: string): LogRows => [
      row({
        count: '1',
        status,
        integrationStatus,
        integrationError,
        httpMethod: 'GET',
        requestPath: '/1.0/agreements/ac4128a6-75f6-4c37-839b-d481da81773e/purposes',
        sourceIp: '35.187.164.48',
      }),
    ];
    const matched = async (rows: LogRows): Promise<ReadonlyArray<string>> =>
      (await run({ environment: 'test', access: rows })).matchedIds;
    assert.deepStrictEqual(await matched(access('503', '503', '-')), ['INTEROP_APIGW_IA10PA5_BAC-SER-UNA-503']);
    assert.deepStrictEqual(
      await matched(
        access(
          '504',
          '-',
          'Execution failed due to a network error communicating with endpoint: Connection reset by peer',
        ),
      ),
      ['INTEROP_APIGW_IA10PA5_API-CON-RES'],
    );
  });

  it('recognizes the refused or timed out connection towards another microservice', async () => {
    const line = (error: string): string =>
      JSON.stringify({
        log:
          '2026-11-06T01:34:11.341Z ERROR [api-gateway] - [CID=3f57f977-a494-45cd-a9cd-4475e467ce3d] ' +
          `[SPANID=f56a32e2-bde9-473b-9e15-37a18eecc8e1] ${UNEXPECTED} Error: connect ${error}`,
        pod_app: 'interop-be-api-gateway',
        pod_namespace: 'prod',
        stream: 'stderr',
      });
    for (const error of ['ECONNREFUSED 10.1.3.223:8088', 'ETIMEDOUT 10.1.5.86:8088']) {
      assert.deepStrictEqual(await matchedForApplicationLine(line(error)), ['INTEROP_APIGW_IA10PA5_CON-REF-TIM']);
    }
  });

  it('recognizes the 500 of the microservice called by interop-be-api-gateway', async () => {
    const message = JSON.stringify({
      log:
        '2026-10-01T15:34:58.560Z WARN [api-gateway] - [CID=26f14f3c-6853-43ad-b766-3916929524d0] ' +
        `[SPANID=9e1ae1d5-c3c9-46ea-83f5-4fca12e94db4] ${UNEXPECTED} Unexpected error - status 500`,
      pod_app: 'interop-be-api-gateway',
      pod_namespace: 'prod',
      stream: 'stdout',
    });
    assert.deepStrictEqual(await matchedForApplicationLine(message), ['INTEROP_APIGW_IA10PA5_DOW-ERR-500']);
  });

  it('tells the expired token from the missing public key behind the same 401', async () => {
    const cid = 'f64a4454-454b-4a7d-b4b4-9bce0d109593';
    const matched = async (service: string, ...texts: ReadonlyArray<string>): Promise<ReadonlyArray<string>> =>
      (
        await run({
          application: [
            row({
              '@message': logLine('WARN', 'api-gateway', cid, `${UNEXPECTED} Token verification failed - status 401`),
              pod_app: alarm.serviceName,
            }),
          ],
          tracker: texts.map((text) =>
            row({ '@message': logLine('WARN', service, cid, text), pod_app: `interop-be-${service}` }),
          ),
        })
      ).matchedIds;
    const expired = 'Token verification failed: TokenExpiredError: jwt expired';
    const publicKey = 'Error getting public key';
    assert.deepStrictEqual(await matched('tenant-process', expired), ['INTEROP_APIGW_IA10PA5_TOK-EXP']);
    assert.deepStrictEqual(await matched('agreement-process', publicKey), ['INTEROP_APIGW_IA10PA5_ERR-GET-PUB-KEY']);
    assert.deepStrictEqual(await matched('agreement-process', expired, publicKey), [
      'INTEROP_APIGW_IA10PA5_TOK-EXP',
      'INTEROP_APIGW_IA10PA5_ERR-GET-PUB-KEY',
    ]);
  });

  it('keeps the missing public key of a request when the token of another request is expired', async () => {
    const unauthorized = `${UNEXPECTED} Token verification failed - status 401`;
    const expired = 'Token verification failed: TokenExpiredError: jwt expired';
    const line = (service: string, cid: string, text: string): LogRows[number] =>
      row({ '@message': logLine('WARN', service, cid, text), pod_app: `interop-be-${service}`, cid });
    const matched = async (tracker: LogRows): Promise<ReadonlyArray<string>> =>
      (
        await executeAlarmWithLogs(buildRunbook(), 'interop-api-1.0-prod-apigw-5xx', (query, groups) => {
          if (groups[0]?.startsWith('amazon-apigateway') === true) return [row({ count: '2', status: '500' })];
          return isCidTrackerQuery(query)
            ? tracker
            : [line('api-gateway', 'cid-a', unauthorized), line('api-gateway', 'cid-b', unauthorized)];
        })
      ).matchedIds;
    const expiredRequest = (cid: string): LogRows => [
      line('tenant-process', cid, expired),
      line('api-gateway', cid, unauthorized),
    ];
    assert.deepStrictEqual(await matched([...expiredRequest('cid-a'), line('api-gateway', 'cid-b', unauthorized)]), [
      'INTEROP_APIGW_IA10PA5_TOK-EXP',
      'INTEROP_APIGW_IA10PA5_ERR-GET-PUB-KEY',
    ]);
    assert.deepStrictEqual(await matched([...expiredRequest('cid-a'), ...expiredRequest('cid-b')]), [
      'INTEROP_APIGW_IA10PA5_TOK-EXP',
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
