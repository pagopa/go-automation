import { omitUndefined } from '@pagopa/go-common/utils';
import { readRowField } from '@pagopa/go-aws/cloudwatch-logs/insights';

import type { ErrorNodeSpec, TreeEnumeratorFn } from '../../../../../engine/index.js';
import { isRequestId, safeCorrelationValue } from '../../../../../engine/internal.js';
import { traceIdReader } from '../../../../common/families/apigw/accessLog/extractTraceId.js';
import {
  pickPrimaryStatusCode,
  readAccessLogField,
  rowMeetsThreshold,
} from '../../../../common/families/apigw/accessLog/accessLogRow.js';
import { occurredAtOf } from '../../../../common/parsing/correlation/occurredAtOf.js';
import { canonicalTraceId } from '../../../../common/parsing/traceIds/traceIdentity.js';
import type { ApiGwRequestLevelConfig } from './ApiGwRequestLevelConfig.js';
import type { CloudWatchLogsRow } from '../../../../common/steps/aws/cloudwatch-logs/CloudWatchLogsRow.js';

/**
 * The enumerator of the root level of a SEND API Gateway runbook: one node per request in error of the access log.
 *
 * A request is identified by its request id; a row without a usable one is a request of its own, with a synthetic
 * key. Each node scopes its access-log rows, the execution-log rows of its request id and the integration-Lambda rows
 * of its `integrationRequestId`, and is labelled with
 * status, method and path. The nodes keep the order of the access log, which is the time order.
 *
 * Complexity: O(R + E) over the access-log and execution-log rows.
 *
 * @param config - Steps and schema of the access log
 * @returns The enumerator
 *
 * @example
 * ```typescript
 * const root = { target: 'api-gateway', scopedSteps: ['query-api-gw-logs'], enumerate: enumerateApiGwRequests(config) };
 * ```
 */
export function enumerateApiGwRequests(config: ApiGwRequestLevelConfig): TreeEnumeratorFn {
  const { schema } = config;
  const readTraceId = traceIdReader(schema);
  return ({ context }) => {
    const rows = asRows(context.stepResults.get(config.accessLogStepId));
    const requests = new Map<string, CloudWatchLogsRow[]>();
    for (const [index, row] of rows.entries()) {
      if (!rowMeetsThreshold(row, config.minStatusCode, schema)) continue;
      const requestId = readAccessLogField(row, schema.requestIdField, schema) ?? '';
      // A row without a usable request id is a request of its own.
      const key = isRequestId(requestId) ? requestId : `row:${String(index)}`;
      const group = requests.get(key) ?? [];
      group.push(row);
      requests.set(key, group);
    }

    const executionRows = new Map<string, CloudWatchLogsRow[]>();
    if (config.executionLogStepId !== undefined) {
      for (const row of asRows(context.stepResults.get(config.executionLogStepId))) {
        const requestId = readRowField(row, 'requestId') ?? '';
        if (requestId === '') continue;
        const group = executionRows.get(requestId) ?? [];
        group.push(row);
        executionRows.set(requestId, group);
      }
    }

    const lambdaRows = new Map<string, CloudWatchLogsRow[]>();
    if (config.integrationLambdaStepId !== undefined) {
      for (const row of asRows(context.stepResults.get(config.integrationLambdaStepId))) {
        const invocationId = readRowField(row, '@requestId') ?? '';
        if (invocationId === '') continue;
        const group = lambdaRows.get(invocationId) ?? [];
        group.push(row);
        lambdaRows.set(invocationId, group);
      }
    }

    const nodes = [...requests.entries()].map(([key, requestRows]): ErrorNodeSpec => {
      const first = requestRows[0] ?? [];
      const requestId = key.startsWith('row:') ? undefined : safeCorrelationValue(key);
      const rawTrace = readTraceId(first) ?? '';
      const traceId = safeCorrelationValue(canonicalTraceId(rawTrace));
      const label = [
        pickPrimaryStatusCode(first, schema),
        readAccessLogField(first, schema.httpMethodField, schema) ?? '',
        readAccessLogField(first, schema.pathField, schema) ?? '',
      ]
        .filter((part) => part !== '')
        .join(' ');
      const occurredAt = occurredAtOf(requestRows);
      // A gap of the execution-log read that names the request leaves it incomplete; the ledger knows its node is.
      const incomplete =
        requestId !== undefined &&
        config.executionLogStepId !== undefined &&
        context.reads.hasGapFor(config.executionLogStepId, { kind: 'requestId', value: requestId });
      return {
        key,
        label: label !== '' ? label : 'richiesta in errore',
        ...(occurredAt !== undefined ? { occurredAt } : {}),
        correlation: {
          ...omitUndefined({ requestId, traceId }),
        },
        // A request without request id was never read in the execution logs, whatever the window did.
        ...(config.executionLogStepId !== undefined && (requestId === undefined || incomplete)
          ? { vars: { apiGwExecutionLogMode: requestId === undefined ? 'no-request-id' : 'incomplete' } }
          : {}),
        scopedOutputs: {
          [config.accessLogStepId]: requestRows,
          ...(config.executionLogStepId !== undefined
            ? { [config.executionLogStepId]: executionRows.get(key) ?? [] }
            : {}),
          ...(config.integrationLambdaStepId !== undefined
            ? { [config.integrationLambdaStepId]: invocationRows(requestRows, lambdaRows) }
            : {}),
        },
      };
    });

    return {
      nodes,
      observedErrors: {
        unit: 'request',
        observed: nodes.length,
        ...(context.reads.isComplete(config.accessLogStepId) ? {} : { lowerBound: true }),
      },
    };
  };
}

/** The integration-Lambda rows of the invocations of a request, in the order of its access-log rows. */
function invocationRows(
  requestRows: ReadonlyArray<CloudWatchLogsRow>,
  lambdaRows: ReadonlyMap<string, ReadonlyArray<CloudWatchLogsRow>>,
): CloudWatchLogsRow[] {
  const ids = new Set(requestRows.map((row) => readRowField(row, 'integrationRequestId') ?? ''));
  return [...ids].flatMap((id) => lambdaRows.get(id) ?? []);
}

/** The rows of a step output, or none. */
function asRows(output: unknown): ReadonlyArray<CloudWatchLogsRow> {
  return Array.isArray(output) ? (output as ReadonlyArray<CloudWatchLogsRow>) : [];
}
