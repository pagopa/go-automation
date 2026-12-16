import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { executeWithLogs } from '../../../../../__tests__/helpers/executeWithLogs.js';
import { logGroupIn } from '../../../../../__tests__/helpers/logGroupIn.js';
import { logRow } from '../../../../../__tests__/helpers/logRow.js';
import { API_GW_LOG_GROUP } from '../knownServices.js';
import { buildRunbook } from '../runbook.js';

const PREFIX = 'SEND_APIGW_PDPB2BAGA_';
const TRACE = '1-6b22b89b-5529d2732fc9d1185ec7c743';
const DELIVERY_PUSH = '/aws/ecs/pn-delivery-push';
const DELIVERY = '/aws/ecs/pn-delivery';
const SAFE_STORAGE = '/aws/ecs/pn-safe-storage';

const FILE_REQUEST = '/delivery-push/IUN/download/legal-facts/safestorage%3A%2F%2FPN_PRINTED-id.pdf';
const SAFE_STORAGE_URL = 'http://vpce.example:8080/safe-storage/v1/files/PN_PRINTED-id.pdf';
const DELIVERY_URL = 'http://internal.example:8080/delivery-private/notifications/IUN';
const DATA_VAULT_URL = 'http://alb.example:8080/datavault-private/v1/recipients/internal';

interface RealOccurrence {
  readonly firedAt: string;
  readonly status: string;
  readonly path: string;
  readonly logs: Readonly<Record<string, ReadonlyArray<readonly [message: string, stackTrace: string]>>>;
  readonly expected: ReadonlyArray<string>;
}

const GET_FILE_ERROR = [
  'Exception in call getFile fileKey=PN_PRINTED-id.pdf error={}',
  `org.springframework.web.reactive.function.client.WebClientResponseException: from GET ${SAFE_STORAGE_URL}`,
] as const;

const REAL_OCCURRENCES: ReadonlyArray<RealOccurrence> = [
  {
    firedAt: '2026-12-16T16:14:31.220Z',
    status: '500',
    path: FILE_REQUEST,
    logs: {
      [DELIVERY_PUSH]: [GET_FILE_ERROR],
      [SAFE_STORAGE]: [
        [
          ' Errore AMAZON S3Exception',
          'software.amazon.awssdk.services.s3.model.S3Exception: A conflicting conditional operation is currently in ' +
            'progress against this resource. Please try again. (Service: S3, Status Code: 409, Request ID: ID)',
        ],
      ],
    },
    expected: ['S3-CON-CON-OPE'],
  },
  {
    firedAt: '2026-12-15T11:30:06.000Z',
    status: '500',
    path: '/delivery-push/IUN/legal-facts/DIGITAL_DELIVERY/PN_LEGAL_FACTS-id.pdf',
    logs: {
      [DELIVERY_PUSH]: [
        [
          'File deleted from safeStorage fileKey=PN_LEGAL_FACTS-id.pdf error={}',
          'org.springframework.web.reactive.function.client.WebClientResponseException$Gone: 410 Gone from GET ' +
            'http://vpce.example:8080/safe-storage/v1/files/PN_LEGAL_FACTS-id.pdf',
        ],
      ],
    },
    expected: ['SAF-STO-FIL-GON'],
  },
  {
    firedAt: '2026-11-30T12:05:00.048Z',
    status: '500',
    path: '/delivery-push/IUN/download/legal-facts/safestorage:',
    logs: {
      [DELIVERY_PUSH]: [GET_FILE_ERROR],
      [SAFE_STORAGE]: [
        [
          '[6c565c6b-84403] 500 Server Error for HTTP GET "/safe-storage/v1/files/safestorage%3A?metadataOnly=false&tags=true"',
          'jakarta.validation.ConstraintViolationException: _getFile.fileKey: must match "^[A-Za-z0-9._\\-]{1,256}$"',
        ],
      ],
    },
    expected: ['SAF-STO-FIL-KEY-MAL'],
  },
  {
    firedAt: '2026-11-27T11:59:00.530Z',
    status: '500',
    path: FILE_REQUEST,
    logs: {
      [DELIVERY_PUSH]: [GET_FILE_ERROR],
      [SAFE_STORAGE]: [
        [
          'Internal Error ---> Unable to execute HTTP request: Cannot reserve 32768 bytes of direct buffer memory ' +
            '(allocated: 134203672, limit: 134217728)',
          '',
        ],
      ],
    },
    expected: ['SAF-STO-DIR-BUF-MEM'],
  },
  {
    firedAt: '2026-12-14T12:14:06.000Z',
    status: '503',
    path: FILE_REQUEST,
    logs: {
      [DELIVERY_PUSH]: [
        [`Error in call url=${DELIVERY_URL} method=GET statusCode=503 SERVICE_UNAVAILABLE and body={"status":503}`, ''],
      ],
    },
    expected: ['DEL-SER-UNA-503'],
  },
  {
    firedAt: '2026-12-14T08:12:06.000Z',
    status: '503',
    path: FILE_REQUEST,
    logs: {
      [DELIVERY_PUSH]: [
        [`Error in call url=${DELIVERY_URL} method=GET statusCode=503 SERVICE_UNAVAILABLE and body={"status":503}`, ''],
      ],
      [DELIVERY]: [
        [
          `Error in call url=${DATA_VAULT_URL}?internalId=PF-id method=GET statusCode=503 SERVICE_UNAVAILABLE and ` +
            'body=<html>\r\n<head><title>503 Service Temporarily Unavailable</title></head>',
          '',
        ],
      ],
    },
    expected: ['DEL-SER-UNA-503', 'DEL-DAT-VAU-HTM-RES'],
  },
  {
    firedAt: '2026-12-12T21:20:06.000Z',
    status: '504',
    path: '/delivery-push/v2.0/IUN/legal-facts',
    logs: {
      [DELIVERY_PUSH]: [
        [
          'pn-exception 500 catched problem=class Problem {\n    title: Internal Server Error\n}',
          'it.pagopa.pn.commons.exceptions.PnInternalException: Internal Server Error\nCaused by: ' +
            `org.springframework.web.client.ResourceAccessException: I/O error on GET request for "${DELIVERY_URL}": ` +
            'Read timed out',
        ],
      ],
      [DELIVERY]: [
        [
          'pn-exception 500 catched problem=class Problem {\n    title: Internal Server Error\n}',
          'it.pagopa.pn.commons.exceptions.PnInternalException: Internal Server Error\nCaused by: ' +
            `org.springframework.web.client.ResourceAccessException: I/O error on GET request for "${DATA_VAULT_URL}": ` +
            'Read timed out',
        ],
      ],
    },
    expected: ['DEL-DAT-VAU-REA-TIM', 'DEL-PUS-END-REQ-TIM-504'],
  },
];

describe('pn-delivery-push-B2B real occurrences', () => {
  for (const { firedAt, status, path, logs, expected } of REAL_OCCURRENCES) {
    it(`${firedAt} resolves as ${expected.join(', ')}`, async () => {
      const fired = new Date(firedAt).getTime();
      const { matchedIds } = await executeWithLogs(
        buildRunbook(),
        {
          startTime: new Date(fired - 5 * 60_000).toISOString(),
          endTime: new Date(fired + 5 * 60_000).toISOString(),
        },
        (_query, groups) => {
          const group = groups[0] ?? '';
          if (group === logGroupIn(API_GW_LOG_GROUP)) {
            return [
              logRow({
                status,
                errorMessage: status === '504' ? 'Endpoint request timed out' : '-',
                authorizerStatus: '200',
                authorizerLatency: '0',
                integrationServiceStatus: status === '504' ? '-' : status,
                requestId: 'request-id',
                xrayTraceId: `Root=${TRACE}`,
                httpMethod: 'GET',
                path,
              }),
            ];
          }
          return (logs[group] ?? []).map(([message, stackTrace]) =>
            logRow({
              '@timestamp': firedAt,
              level: 'ERROR',
              '@message': JSON.stringify({ message, level: 'ERROR', stack_trace: stackTrace }),
              trace_id: TRACE,
            }),
          );
        },
      );
      assert.deepStrictEqual(
        matchedIds,
        expected.map((code) => `${PREFIX}${code}`),
      );
    });
  }
});
