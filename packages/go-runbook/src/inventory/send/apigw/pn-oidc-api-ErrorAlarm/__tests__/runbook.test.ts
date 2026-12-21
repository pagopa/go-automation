import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildRunbook } from '../runbook.js';
import { API_GW_LOG_GROUP } from '../knownServices.js';
import { executeWithLogs } from '../../../../../__tests__/helpers/executeWithLogs.js';
import { logRow } from '../../../../../__tests__/helpers/logRow.js';
import type { RunbookLogsExecution } from '../../../../../__tests__/helpers/RunbookLogsExecution.js';
import { logGroupIn } from '../../../../../__tests__/helpers/logGroupIn.js';

// Access-log and pn-oidcLambda rows of real production requests of 21/12/2026.
const ALARM = 'pn-oidc-api-ErrorAlarm';
const STATE_ID = '6e33a330-dd6a-4633-8ff5-7e2f0f28779c';
const ORIGIN_ID = '101beaae-1ba2-40d5-a9b0-f0652de91e3d';
const AAR_ID = '9b51e2f6-9b14-405b-8255-ce56d37d563f';

const STATE_NOT_FOUND = [
  `START RequestId: ${STATE_ID} Version: $LATEST\n`,
  `2026-12-21T16:57:01.927Z\t${STATE_ID}\tINFO\tConnecting to Redis\n`,
  `2026-12-21T16:57:01.964Z\t${STATE_ID}\tINFO\tConnection OK\n`,
  `2026-12-21T16:57:01.967Z\t${STATE_ID}\tDEBUG\tGenerateKoResponse this err: Oidc state not found\n`,
  `REPORT RequestId: ${STATE_ID}\tDuration: 54.87 ms\tBilled Duration: 55 ms\tMemory Size: 256 MB\tMax Memory Used: 198 MB\t\n`,
  `END RequestId: ${STATE_ID}\n`,
];
const ORIGIN_NOT_ALLOWED = [
  `START RequestId: ${ORIGIN_ID} Version: $LATEST\n`,
  `2026-12-21T12:46:53.223Z\t${ORIGIN_ID}\tERROR\tOrigin: https://cittadini.notifichedigitali.it. is not allowed\n`,
  `2026-12-21T12:46:53.224Z\t${ORIGIN_ID}\tDEBUG\tGenerateKoResponse this err: Origin not allowed\n`,
  `END RequestId: ${ORIGIN_ID}\n`,
];
const INVALID_AAR = [
  `START RequestId: ${AAR_ID} Version: $LATEST\n`,
  `2026-12-21T15:06:55.397Z\t${AAR_ID}\tDEBUG\tGenerateKoResponse this err: Invalid aar\n`,
  `END RequestId: ${AAR_ID}\n`,
];

interface Request {
  readonly status: string;
  readonly method: string;
  readonly path: string;
  readonly integrationRequestId?: string;
  readonly errorMessage?: string;
}

const TOKEN_400: Request = { status: '400', method: 'POST', path: '/oidc/token', integrationRequestId: STATE_ID };
const AUTHORIZE_500: Request = {
  status: '500',
  method: 'GET',
  path: '/oidc/authorize',
  integrationRequestId: ORIGIN_ID,
};
const AUTHORIZE_AAR_400: Request = {
  status: '400',
  method: 'GET',
  path: '/oidc/authorize',
  integrationRequestId: AAR_ID,
};
const MISSING_ORIGIN: Request = {
  status: '400',
  method: 'GET',
  path: '/oidc/authorize',
  errorMessage: 'Missing required request parameters: [Origin]',
};

async function execute(
  requests: ReadonlyArray<Request>,
  invocations: ReadonlyArray<ReadonlyArray<string>>,
): Promise<RunbookLogsExecution> {
  return executeWithLogs(
    buildRunbook(),
    { alarmName: ALARM, startTime: '2026-12-21T12:40:00.000Z', endTime: '2026-12-21T17:00:00.000Z' },
    (query, [group = '']) => {
      if (group === logGroupIn(API_GW_LOG_GROUP)) {
        // The first read takes only the 5xx; the fallback read the 4xx too.
        const min = query.includes('status >= 500') ? 500 : 400;
        return requests
          .filter(({ status }) => Number(status) >= min)
          .map((request, index) =>
            logRow({
              status: request.status,
              httpMethod: request.method,
              path: request.path,
              requestId: `0000000${String(index)}-0000-4000-8000-000000000000`,
              xrayTraceId: `Root=1-6b2929d8-3f8a179e55e273cf6eac1c8${String(index)}`,
              integrationRequestId: request.integrationRequestId ?? '-',
              integrationServiceStatus: request.integrationRequestId === undefined ? '-' : '200',
              errorMessage: request.errorMessage ?? '-',
            }),
          );
      }
      assert.equal(group, '/aws/lambda/pn-oidcLambda');
      return invocations.flatMap((lines) =>
        lines.map((message) => {
          const requestId = /RequestId: ([\da-f-]{36})|\t([\da-f-]{36})\t/.exec(message);
          return logRow({ '@requestId': requestId?.[1] ?? requestId?.[2] ?? '', '@message': message });
        }),
      );
    },
  );
}

function codes(execution: RunbookLogsExecution): ReadonlyArray<string> {
  return [...new Set(execution.result.detections.map(({ knownError }) => knownError.code))];
}

describe('pn-oidc-api-ErrorAlarm runbook', () => {
  it('recognizes the missing OIDC state of a 400 on POST /oidc/token from the Lambda logs', async () => {
    const execution = await execute([TOKEN_400], [STATE_NOT_FOUND]);
    assert.equal(execution.result.status, 'completed');
    assert.deepEqual(codes(execution), ['SEND_APIGW_POAEA_OID-STA-NOT-FOU']);
    assert.equal(execution.draft?.kind, 'KNOWN_CASE');
    assert.equal(execution.draft.proposedStatus, 'IN_PROGRESS');
    assert.ok(execution.draft.links.some(({ name }) => name === 'Thread Slack 18/11/2026'));
    const lambda = execution.queries.find(({ groups }) => groups[0] === '/aws/lambda/pn-oidcLambda');
    assert.ok(lambda?.query.includes(STATE_ID));
  });

  it('recognizes the origin not allowed of a 500 on GET /oidc/authorize, reading only the 5xx', async () => {
    const execution = await execute([TOKEN_400, AUTHORIZE_500], [STATE_NOT_FOUND, ORIGIN_NOT_ALLOWED]);
    assert.deepEqual(codes(execution), ['SEND_APIGW_POAEA_ORI-NOT-ALL']);
    assert.equal(execution.draft?.kind, 'KNOWN_CASE');
    assert.equal(
      execution.draft.conclusionNotes,
      'Risoluzione non documentata. Errore segnalato allo SU il 17/11/2026.',
    );
  });

  it('recognizes the missing Origin parameter from the access log alone', async () => {
    const execution = await execute([MISSING_ORIGIN], []);
    assert.deepEqual(codes(execution), ['SEND_APIGW_POAEA_MIS-ORI-PAR']);
    assert.ok(execution.queries.every(({ groups }) => groups[0] !== '/aws/lambda/pn-oidcLambda'));
  });

  it('gives each request the Lambda rows of its own invocation', async () => {
    const execution = await execute([TOKEN_400, AUTHORIZE_AAR_400], [STATE_NOT_FOUND, INVALID_AAR]);
    assert.deepEqual(codes(execution), ['SEND_APIGW_POAEA_OID-STA-NOT-FOU']);
    assert.equal(execution.draft?.kind, 'KNOWN_CASE');
    assert.ok(execution.draft.conclusionNotes.includes('Errori senza caso noto: 1'));
  });

  it('keeps undocumented KO responses and near matches unknown', async () => {
    for (const [requests, invocations] of [
      [[AUTHORIZE_AAR_400], [INVALID_AAR]],
      [[TOKEN_400], []],
      [[{ ...TOKEN_400, status: '500' }], [STATE_NOT_FOUND]],
      [[{ ...AUTHORIZE_500, status: '400' }], [ORIGIN_NOT_ALLOWED]],
      [[{ ...MISSING_ORIGIN, errorMessage: 'Missing required request parameters: [idp]' }], []],
    ] as const) {
      const execution = await execute(requests, invocations);
      assert.deepEqual(codes(execution), []);
      assert.equal(execution.draft?.kind, 'UNKNOWN_CASE_CONTEXT');
    }
  });
});
