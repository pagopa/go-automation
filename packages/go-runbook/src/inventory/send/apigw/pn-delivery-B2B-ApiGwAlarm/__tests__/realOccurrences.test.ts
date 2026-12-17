import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import type { GOLogsInsightsResultField } from '@pagopa/go-aws/cloudwatch-logs/insights';
import { GOLogger } from '@pagopa/go-common/logging';

import { RunbookEngine } from '../../../../../engine/index.js';
import { createTestServiceRegistry, type ServiceRegistry } from '../../../../../toolkits/send/index.js';

import { buildRunbook } from '../runbook.js';
import { API_GW_LOG_GROUP, B2B_API_GW_EXECUTION_LOG_GROUP, VERSIONING_LAMBDA_LOG_GROUP } from '../knownServices.js';
import { treeNodeVars } from '../../../../../__tests__/helpers/treeNodeVars.js';
import { logGroupIn } from '../../../../../__tests__/helpers/logGroupIn.js';
import { withSameReaderAccounts } from '../../../../../__tests__/helpers/withSameReaderAccounts.js';

type EvidenceKind =
  | 'no-application-logs'
  | 'no-application-logs-internal-error'
  | 'timeout-empty-execution'
  | 'timeout-expired-execution'
  | 'external-registries-selfcare-timeout'
  | 'external-registries-connection-aborted'
  | 'f24-gone'
  | 'missing-payment'
  | 'selfcare-500'
  | 'delivery-push-html'
  | 'lambda-invocation-500'
  | 'authorizer-timeout';

interface RealOccurrence {
  readonly firedAt: string;
  readonly kind: EvidenceKind;
  readonly expectedKnownErrorCode: string;
}

const REAL_OCCURRENCES: ReadonlyArray<RealOccurrence> = [
  {
    firedAt: '2026-07-22T08:53:28.977Z',
    kind: 'no-application-logs-internal-error',
    expectedKnownErrorCode: 'SEND_APIGW_PDB2BAGA_API-500-NO-APP-LOG',
  },
  {
    firedAt: '2026-06-16T14:16:25.590Z',
    kind: 'no-application-logs',
    expectedKnownErrorCode: 'SEND_APIGW_PDB2BAGA_API-500-NO-APP-LOG',
  },
  {
    firedAt: '2026-08-28T03:39:34.634Z',
    kind: 'timeout-empty-execution',
    expectedKnownErrorCode: 'SEND_APIGW_PDB2BAGA_API-END-TIM-NO-DEL-LOG',
  },
  {
    firedAt: '2026-08-14T10:23:36.004Z',
    kind: 'timeout-expired-execution',
    expectedKnownErrorCode: 'SEND_APIGW_PDB2BAGA_API-END-TIM-NO-DEL-LOG',
  },
  {
    firedAt: '2026-08-11T07:35:30.208Z',
    kind: 'f24-gone',
    expectedKnownErrorCode: 'SEND_APIGW_PDB2BAGA_PN-F24-SAF-STO-MET-GON',
  },
  {
    firedAt: '2026-08-10T09:41:30.242Z',
    kind: 'missing-payment',
    expectedKnownErrorCode: 'SEND_APIGW_PDB2BAGA_DEL-MIS-PAY-ATT-IND',
  },
  {
    firedAt: '2026-08-09T14:53:33.687Z',
    kind: 'external-registries-selfcare-timeout',
    expectedKnownErrorCode: 'SEND_APIGW_PDB2BAGA_EXT-REG-SEL-REA-TIM',
  },
  {
    firedAt: '2026-08-09T08:44:29.821Z',
    kind: 'external-registries-connection-aborted',
    expectedKnownErrorCode: 'SEND_APIGW_PDB2BAGA_EXT-REG-CON-ABO',
  },
  {
    firedAt: '2026-08-05T10:31:49.963Z',
    kind: 'selfcare-500',
    expectedKnownErrorCode: 'SEND_APIGW_PDB2BAGA_DAT-VAU-SEL-500',
  },
  {
    firedAt: '2026-12-11T16:34:00.000Z',
    kind: 'delivery-push-html',
    expectedKnownErrorCode: 'SEND_APIGW_PDB2BAGA_PN-DEL-RIC-HTM',
  },
  {
    firedAt: '2026-11-19T14:42:00.000Z',
    kind: 'lambda-invocation-500',
    expectedKnownErrorCode: 'SEND_APIGW_PDB2BAGA_API-LAM-INV-500',
  },
  {
    firedAt: '2026-12-14T07:51:00.000Z',
    kind: 'authorizer-timeout',
    expectedKnownErrorCode: 'SEND_APIGW_COMMON_API-GW-AUT-TIM',
  },
];

function row(fields: Record<string, string>): GOLogsInsightsResultField[] {
  return Object.entries(fields).map(([field, value]) => ({ field, value }));
}

function assertNever(value: never): never {
  throw new Error(`Unsupported evidence kind: ${String(value)}`);
}

function accessLogRow(kind: EvidenceKind): GOLogsInsightsResultField[] {
  const common = {
    authorizerStatus: '200',
    authorizerLatency: '0',
    integrationServiceStatus: '-',
    requestId: `request-${kind}`,
    xrayTraceId: 'Root=1-6a7593ba-7496b2865ca36ac86dcb98e3',
    httpMethod: 'GET',
  };

  switch (kind) {
    case 'no-application-logs':
      return row({
        ...common,
        status: '500',
        errorMessage: '-',
        path: '/delivery/v2.6/notifications/sent/IUN',
      });
    case 'no-application-logs-internal-error':
      return row({
        ...common,
        status: '500',
        errorMessage: 'Internal server error',
        path: '/delivery/v2.6/notifications/sent/IUN',
      });
    case 'timeout-empty-execution':
    case 'timeout-expired-execution':
    case 'external-registries-selfcare-timeout':
    case 'external-registries-connection-aborted':
      return row({
        ...common,
        status: '504',
        errorMessage: 'Endpoint request timed out',
        path: '/delivery/v2.7/notifications/sent/IUN',
      });
    case 'f24-gone':
      return row({
        ...common,
        status: '500',
        errorMessage: '-',
        path: '/delivery/notifications/sent/IUN/attachments/payment/0/F24',
      });
    case 'missing-payment':
      return row({
        ...common,
        status: '500',
        errorMessage: '-',
        path: '/delivery/notifications/sent/IUN/attachments/payment/0/PAGOPA',
      });
    case 'selfcare-500':
      return row({
        ...common,
        status: '500',
        errorMessage: '-',
        httpMethod: 'POST',
        path: '/delivery/v2.3/requests',
      });
    case 'delivery-push-html':
      return row({
        ...common,
        status: '503',
        errorMessage: '-',
        path: '/delivery/v2.9/notifications/sent/IUN',
      });
    case 'lambda-invocation-500':
      return row({
        ...common,
        status: '500',
        errorMessage: 'Internal server error',
        path: '/delivery/v2.8/notifications/sent/IUN',
      });
    case 'authorizer-timeout':
      return row({
        ...common,
        status: '500',
        errorMessage: '-',
        authorizerStatus: '500',
        authorizerLatency: '10012',
        path: '/delivery/v2.6/notifications/sent/IUN',
      });
    default:
      return assertNever(kind);
  }
}

function deliveryRows(kind: EvidenceKind): ReadonlyArray<ReadonlyArray<GOLogsInsightsResultField>> {
  switch (kind) {
    case 'no-application-logs':
    case 'no-application-logs-internal-error':
    case 'timeout-empty-execution':
    case 'timeout-expired-execution':
    case 'lambda-invocation-500':
    case 'authorizer-timeout':
      return [];
    case 'delivery-push-html':
      return [
        row({
          level: 'ERROR',
          '@message':
            'Error in call url=http://internal.example:8080/delivery-push-private/IUN/history?numberOfRecipients=1 ' +
            'method=GET statusCode=503 SERVICE_UNAVAILABLE and ' +
            'body={"detail":"See logs for details in PN-DELIVERY-PUSH"}',
          trace_id: '1-6a7593ba-7496b2865ca36ac86dcb98e3',
        }),
      ];
    case 'external-registries-selfcare-timeout':
    case 'external-registries-connection-aborted':
      return [
        row({
          level: 'ERROR',
          '@message':
            'Error during retrieve of the groups - ResourceAccessException: I/O error on GET request for ' +
            'http://internal.example:8080/ext-registry-private/pa/v1/groups-all: Read timed out; ' +
            'nested exception is java.net.SocketTimeoutException: Read timed out',
          trace_id: '1-6a7593ba-7496b2865ca36ac86dcb98e3',
        }),
      ];
    case 'f24-gone':
      return [
        row({
          level: 'ERROR',
          '@message':
            'Error in call url=http://internal.example:8080/f24-private/pdf/IUN?pathTokens=0%2C0&cost=560 ' +
            'method=GET statusCode=500 INTERNAL_SERVER_ERROR and body={"detail":"See logs for details in PN-F24"}',
          trace_id: '1-6a7593ba-7496b2865ca36ac86dcb98e3',
        }),
      ];
    case 'missing-payment':
      return [
        row({
          level: 'ERROR',
          '@message':
            '[AUD_NT_ATCHOPEN_SND] FAILURE - Notification without payment attachment index - ' +
            'code: PN_DELIVERY_NOTIFICATIONWITHOUTPAYMENTATTACHMENT',
          trace_id: '1-6a7593ba-7496b2865ca36ac86dcb98e3',
        }),
      ];
    case 'selfcare-500':
      return [
        row({
          level: 'ERROR',
          '@message':
            'Error in call url=http://internal.example:8080/datavault-private/v1/recipients/external/PG ' +
            'method=POST statusCode=500 body={"traceId":"FALLBACK-UUID:ebf9ee53-54bb-4ef2-89a3-850773eb8214"}',
          trace_id: '1-6a7593ba-7496b2865ca36ac86dcb98e3',
        }),
      ];
    default:
      return assertNever(kind);
  }
}

function createServices(kind: EvidenceKind, calls: string[]): ServiceRegistry {
  return withSameReaderAccounts(
    createTestServiceRegistry({
      cloudWatchLogs: {
        query: async (
          logGroups: ReadonlyArray<string>,
        ): Promise<ReadonlyArray<ReadonlyArray<GOLogsInsightsResultField>>> => {
          await Promise.resolve();
          const logGroup = logGroups[0] ?? '';
          calls.push(logGroup);

          if (logGroup === logGroupIn(API_GW_LOG_GROUP)) return [accessLogRow(kind)];
          if (logGroup === logGroupIn(B2B_API_GW_EXECUTION_LOG_GROUP)) {
            if (
              kind === 'no-application-logs-internal-error' ||
              kind === 'timeout-expired-execution' ||
              kind === 'external-registries-selfcare-timeout' ||
              kind === 'external-registries-connection-aborted'
            ) {
              throw new Error('MalformedQueryException: time range exceeds the log groups log retention settings');
            }
            if (kind === 'lambda-invocation-500') {
              return [
                row({
                  '@message':
                    '(request-lambda-invocation-500) Lambda invocation failed with status: 500. Lambda request id: N/A',
                }),
              ];
            }
            return [];
          }
          if (logGroup === '/aws/ecs/pn-delivery') return deliveryRows(kind);
          if (logGroup === logGroupIn(VERSIONING_LAMBDA_LOG_GROUP)) return [];
          if (logGroup === '/aws/ecs/pn-external-registries') {
            if (kind === 'external-registries-selfcare-timeout') {
              return [
                row({
                  level: 'ERROR',
                  '@message':
                    'pn-exception 500 catched problem=class Problem { title: Internal Server Error }\n' +
                    'Error has been observed at the following site(s):\n' +
                    '*__checkpoint ⇢ Request to GET https://api.selfcare.pagopa.it/external/v2/user-groups ' +
                    '[DefaultWebClient]\n' +
                    'Caused by: io.netty.handler.timeout.ReadTimeoutException: null',
                  trace_id: '6a7593ba7496b2865ca36ac86dcb98e3',
                }),
              ];
            }
            if (kind === 'external-registries-connection-aborted') {
              return [
                row({
                  level: 'ERROR',
                  '@message':
                    'pn-exception 500 catched problem=class Problem { title: Internal Server Error }\n' +
                    'Caused by: reactor.netty.channel.AbortedException: ' +
                    'Connection has been closed BEFORE send operation',
                  trace_id: '6a7593ba7496b2865ca36ac86dcb98e3',
                }),
              ];
            }
          }
          if (logGroup === '/aws/ecs/pn-delivery-push' && kind === 'delivery-push-html') {
            return [
              row({
                level: 'ERROR',
                '@message':
                  'Error in call url=http://internal.example:8080/timeline-service-private/history/IUN?numberOfRecipients=1 ' +
                  'method=GET statusCode=503 SERVICE_UNAVAILABLE and body=<html>\r\n<head>',
                trace_id: '1-6a7593ba-7496b2865ca36ac86dcb98e3',
              }),
            ];
          }
          if (logGroup === '/aws/ecs/pn-f24' && kind === 'f24-gone') {
            return [
              row({
                level: 'ERROR',
                '@message':
                  'WebClientResponseException$Gone: 410 Gone from GET ' +
                  'http://vpce.example:8080/safe-storage/v1/files/PN_F24_META-id.json',
                trace_id: '1-6a7593ba-7496b2865ca36ac86dcb98e3',
              }),
            ];
          }
          if (logGroup === '/aws/ecs/pn-data-vault-sep' && kind === 'selfcare-500') {
            return [
              row({
                level: 'ERROR',
                '@message':
                  '[DOWNSTREAM] Service SelfcarePG returned errors=500 Internal Server Error from POST ' +
                  'https://api.selfcare.pagopa.it/external/data-vault/v1/pn-pg/institutions/add ' +
                  'FALLBACK-UUID:ebf9ee53-54bb-4ef2-89a3-850773eb8214',
                trace_id: '6a7593ba7496b2865ca36ac86dcb98e3',
              }),
            ];
          }
          return [];
        },
      },
    }),
  );
}

describe('pn-delivery-B2B real occurrence regressions', () => {
  for (const occurrence of REAL_OCCURRENCES) {
    it(`${occurrence.firedAt} resolves as ${occurrence.expectedKnownErrorCode}`, async () => {
      const calls: string[] = [];
      const firedAt = new Date(occurrence.firedAt);
      const result = await new RunbookEngine(new GOLogger()).execute(
        buildRunbook(),
        new Map([
          ['startTime', new Date(firedAt.getTime() - 10 * 60_000).toISOString()],
          ['endTime', new Date(firedAt.getTime() + 5 * 60_000).toISOString()],
        ]),
        createServices(occurrence.kind, calls),
      );

      assert.strictEqual(result.status, 'completed');
      assert.deepStrictEqual(
        result.detections.map((detection) => detection.knownError.code),
        [occurrence.expectedKnownErrorCode],
      );
      // A failed authorizer never reaches the service.
      assert.strictEqual(calls.includes('/aws/ecs/pn-delivery'), occurrence.kind !== 'authorizer-timeout');

      if (occurrence.kind === 'no-application-logs' || occurrence.kind === 'no-application-logs-internal-error') {
        assert.ok(calls.includes(logGroupIn(VERSIONING_LAMBDA_LOG_GROUP)));
        assert.strictEqual(treeNodeVars(result).get('versioningLambdaProbeState'), 'queried');
        assert.strictEqual(treeNodeVars(result).get('versioningLambdaErrorCount'), '0');
      }

      if (
        occurrence.kind === 'no-application-logs-internal-error' ||
        occurrence.kind === 'timeout-expired-execution' ||
        occurrence.kind === 'external-registries-selfcare-timeout' ||
        occurrence.kind === 'external-registries-connection-aborted'
      ) {
        assert.strictEqual(treeNodeVars(result).get('apiGwExecutionLogMode'), 'unavailable');
        assert.match(treeNodeVars(result).get('apiGwExecutionLogUnavailableReason') ?? '', /retention settings/);
      }
    });
  }
});
