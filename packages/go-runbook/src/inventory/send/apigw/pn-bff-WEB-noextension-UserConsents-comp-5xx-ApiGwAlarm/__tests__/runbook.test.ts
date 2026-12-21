import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildRunbook } from '../runbook.js';
import { API_GW_LOG_GROUP } from '../knownServices.js';
import { executeWithLogs } from '../../../../../__tests__/helpers/executeWithLogs.js';
import { logRow } from '../../../../../__tests__/helpers/logRow.js';
import type { RunbookLogsExecution } from '../../../../../__tests__/helpers/RunbookLogsExecution.js';
import { logGroupIn } from '../../../../../__tests__/helpers/logGroupIn.js';

// BFF rows of real production occurrences (10/12, 11/11 and 01/11/2026), reduced to the fields and stack lines the
// cases read.
const ALARM = 'pn-bff-WEB-noextension-UserConsents-comp-5xx-ApiGwAlarm';
const ROOT = '1-6b1b142a-7b17110d48ac518519adc97b';
const ALB = 'internal-EcsA-20230522152202180500000011-96161141.eu-south-1.elb.amazonaws.com';
const READ_TIMEOUT = 'nested exception is io.netty.handler.timeout.ReadTimeoutException';
const WEB_CLIENT_READ_TIMEOUT = `org.springframework.web.reactive.function.client.WebClientRequestException: ${READ_TIMEOUT}`;

const CONNECTION_MESSAGE = `[ad96fc3f-4, L:/10.10.40.155:54892 - R:${ALB}/10.10.20.177:8080] The connection observed an error`;
const RETRIES_MESSAGE = `Retries exhausted 0, with last Exception: ${READ_TIMEOUT}`;
const PN_EXCEPTION =
  'pn-exception 500 catched problem=class Problem {\n    type: GENERIC_ERROR\n    status: 500\n    title: Internal Server Error\n    detail: Errore generico\n    traceId: FALLBACK-UUID:64a9bbbd-97fb-4f67-aca9-9383896ea647\n    timestamp: 2026-12-10T21:05:54.800441227Z\n    errors: [class ProblemError {\n        code: PN_GENERIC_ERROR\n        element: null\n        detail: none\n    }]\n}';

function bffLine(level: string, message: string, stackTrace?: string): string {
  return JSON.stringify({
    '@timestamp': '2026-12-10T21:05:54.799Z',
    message,
    logger_name: 'it.pagopa.pn.commons.pnclients.CommonBaseClient',
    level,
    ...(stackTrace === undefined ? {} : { stack_trace: stackTrace }),
    trace_id: ROOT,
  });
}

function bffError(consent: string, cause = WEB_CLIENT_READ_TIMEOUT): string {
  return bffLine(
    'ERROR',
    PN_EXCEPTION,
    `it.pagopa.pn.commons.exceptions.PnInternalException: Internal Server Error; nested exception is ${cause}\n` +
      '\tat it.pagopa.pn.commons.exceptions.ExceptionHelper.handleException(ExceptionHelper.java:81)\n' +
      '\tSuppressed: reactor.core.publisher.FluxOnAssembly$OnAssemblyException: \n' +
      'Error has been observed at the following site(s):\n' +
      `\t*__checkpoint ⇢ Request to GET http://${ALB}:8080/user-consents/v1/consents/${consent} [DefaultWebClient]\n`,
  );
}

const EXCEPTION_CAUGHT = bffLine(
  'WARN',
  'Exception caught by retry',
  `${WEB_CLIENT_READ_TIMEOUT}\n\tat org.springframework.web.reactive.function.client.ExchangeFunctions$DefaultExchangeFunction.lambda$wrapException$9(ExchangeFunctions.java:141)\n`,
);
const CONNECTION_ERROR = bffLine('WARN', CONNECTION_MESSAGE, 'io.netty.handler.timeout.ReadTimeoutException: null\n');
const RETRIES_EXHAUSTED = bffLine('WARN', RETRIES_MESSAGE);
const ENDING_PROCESS = bffLine('WARN', `Ending process _getTosPrivacyV2 with errors=${READ_TIMEOUT}`);
const DNS_FAILURE =
  `Failed to resolve '${ALB}' and search domain query for configured domains failed as well: [eu-south-1.compute.internal]; ` +
  `nested exception is io.netty.resolver.dns.DnsResolveContext$SearchDomainUnknownHostException: Failed to resolve '${ALB}'`;

const CON_OBS = 'SEND_APIGW_PBWEBNUCC5AGA_CON-OBS-AN-ERR';
const RET_EXH = 'SEND_APIGW_PBWEBNUCC5AGA_RET-EXH-REA-TIM';
const TOS_TIMEOUT = 'SEND_APIGW_PBWEBNUCC5AGA_USE-CON-TOS-REA-TIM';
const READ_TIMEOUT_RESOLUTION =
  'Read timeout: nessuna azione per questa occorrenza. Azioni finali: verificare la ricorrenza dell’allarme nelle 24 ore precedenti prima di chiudere.';

async function execute(bffLines: ReadonlyArray<string>, path = '/bff/v2/tos-privacy'): Promise<RunbookLogsExecution> {
  return executeWithLogs(
    buildRunbook(),
    { alarmName: ALARM, startTime: '2026-12-10T21:02:49.635Z', endTime: '2026-12-10T21:12:49.635Z' },
    (_query, [group = '']) => {
      if (group === logGroupIn(API_GW_LOG_GROUP)) {
        return [
          logRow({
            status: '500',
            httpMethod: 'GET',
            path,
            xrayTraceId: `Root=${ROOT}`,
            requestId: 'request-id',
            authorizerStatus: '200',
            authorizerLatency: '140',
            integrationServiceStatus: '500',
            errorMessage: '-',
          }),
        ];
      }
      if (group !== '/aws/ecs/pn-bff') return [];
      return bffLines.map((line) => {
        const { level, message } = JSON.parse(line) as { readonly level: string; readonly message: string };
        return logRow({ '@timestamp': '2026-12-10 21:05:54.799', level, message, '@message': line, trace_id: ROOT });
      });
    },
  );
}

function codes(execution: RunbookLogsExecution): ReadonlyArray<string> {
  return [...new Set(execution.result.detections.map(({ knownError }) => knownError.code))];
}

describe('WEB UserConsents API Gateway runbook', () => {
  it('recognizes the connection error, the exhausted retries and the TOS read timeout of 10/12/2026', async () => {
    const execution = await execute([
      EXCEPTION_CAUGHT,
      CONNECTION_ERROR,
      RETRIES_EXHAUSTED,
      ENDING_PROCESS,
      bffError('TOS'),
    ]);
    assert.equal(execution.result.status, 'completed');
    assert.deepEqual(codes(execution), [CON_OBS, RET_EXH, TOS_TIMEOUT]);
    assert.equal(execution.draft?.kind, 'KNOWN_CASE');
    assert.equal(execution.draft.proposedStatus, 'IN_PROGRESS');
    assert.deepEqual(execution.draft.finalActions, []);
    assert.ok(execution.draft.conclusionNotes.includes('Potenziale problema di rete AWS fra i microservizi'));
    assert.ok(execution.draft.conclusionNotes.includes(READ_TIMEOUT_RESOLUTION));
    assert.ok(!execution.draft.conclusionNotes.includes('Errori senza caso noto'));
    assert.ok(execution.draft.links.some(({ name }) => name === 'Thread Slack 31/10/2025'));
    assert.ok(execution.draft.resources.some(({ name }) => name === 'pn-user-attributes'));
  });

  it('recognizes the exhausted retries on another consent, as on 11/11/2026', async () => {
    const execution = await execute([RETRIES_EXHAUSTED, EXCEPTION_CAUGHT, ENDING_PROCESS, bffError('DATAPRIVACY')]);
    assert.deepEqual(codes(execution), [RET_EXH]);
    assert.equal(execution.draft?.kind, 'KNOWN_CASE');
    assert.equal(execution.draft.conclusionNotes, READ_TIMEOUT_RESOLUTION);
  });

  it('recognizes the TOS read timeout alone, on both public paths', async () => {
    for (const path of ['/bff/v2/tos-privacy', '/v1/pg/tos-privacy']) {
      assert.deepEqual(codes(await execute([bffError('TOS')], path)), [TOS_TIMEOUT]);
    }
  });

  it('keeps the DNS failure of 01/11/2026 and a generic 500 unknown', async () => {
    for (const lines of [
      [bffLine('WARN', `Retries exhausted 0, with last Exception: ${DNS_FAILURE}`), bffError('TOS', DNS_FAILURE)],
      [bffLine('ERROR', 'Internal Server Error')],
      [],
    ]) {
      const execution = await execute(lines);
      assert.deepEqual(codes(execution), []);
      assert.equal(execution.draft?.kind, 'UNKNOWN_CASE_CONTEXT');
    }
  });

  it('does not take near matches for the documented signatures', async () => {
    for (const lines of [
      [bffLine('WARN', 'The connection observed an error')],
      [bffLine('WARN', CONNECTION_MESSAGE.replace('observed an error', 'observed an errorX'))],
      [bffLine('WARN', RETRIES_MESSAGE.replace('ReadTimeoutException', 'ConnectTimeoutException'))],
      [bffError('TOS', WEB_CLIENT_READ_TIMEOUT.replace('ReadTimeoutException', 'ConnectTimeoutException'))],
      [bffError('TOSX')],
    ]) {
      assert.deepEqual(codes(await execute(lines)), []);
    }
  });

  it('does not attribute the signatures of another service to pn-bff', async () => {
    const execution = await executeWithLogs(
      buildRunbook(),
      { alarmName: ALARM, startTime: '2026-12-10T21:02:49.635Z', endTime: '2026-12-10T21:12:49.635Z' },
      (_query, [group = '']) => {
        if (group === logGroupIn(API_GW_LOG_GROUP)) {
          return [
            logRow({
              status: '500',
              httpMethod: 'GET',
              path: '/bff/v2/tos-privacy',
              xrayTraceId: `Root=${ROOT}`,
              authorizerStatus: '200',
              integrationServiceStatus: '500',
              errorMessage: '-',
            }),
          ];
        }
        if (group === '/aws/ecs/pn-bff') {
          return [
            logRow({
              level: 'INFO',
              message: `Request to GET http://${ALB}:8080/user-consents/v1/consents/TOS`,
              '@message': bffLine(
                'INFO',
                `Invoking operation getConsentByType url=http://${ALB}:8080/user-consents/v1/consents/TOS`,
              ),
              trace_id: ROOT,
            }),
          ];
        }
        if (group === '/aws/ecs/pn-user-attributes') {
          return [
            logRow({
              level: 'WARN',
              message: RETRIES_MESSAGE,
              '@message': bffLine('WARN', RETRIES_MESSAGE),
              trace_id: ROOT,
            }),
          ];
        }
        return [];
      },
    );
    assert.ok(execution.queries.some(({ groups }) => groups[0] === '/aws/ecs/pn-user-attributes'));
    assert.deepEqual(codes(execution), []);
  });
});
