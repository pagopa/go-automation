import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type {
  AWSCloudWatchLogsQueryOptions,
  AWSCloudWatchLogsQueryResult,
  AWSCloudWatchLogsTimeRange,
} from '@pagopa/go-aws/cloudwatch-logs';
import type { GOLogsInsightsResultField } from '@pagopa/go-aws/cloudwatch-logs/insights';
import { GOLogger } from '@pagopa/go-common/logging';

import { RunbookEngine } from '../../../../../engine/index.js';
import { createTestServiceRegistry, SEND_ACCOUNTS, service } from '../../../../../toolkits/send/index.js';
import { buildRunbook } from '../runbook.js';
import { POSTEL_WORKED_BATCH_QUERY, VerifyPostelBatchesStep } from '../VerifyPostelBatchesStep.js';
import type { OperationalContext } from '../../../../../toolkits/common/services/OperationalContext.js';
import { EMPTY_RUNBOOK_READS } from '../../../../../engine/reads/EMPTY_RUNBOOK_READS.js';
import { withSameReaderAccounts } from '../../../../../__tests__/helpers/withSameReaderAccounts.js';

const BATCH_1 = '4e761d4d-5b3d-4c7b-8d77-7f81353b2d5b';
const BATCH_2 = '8a859d33-fb60-47da-a429-879ba7f9c609';

interface QueryCall {
  readonly logGroups: ReadonlyArray<string>;
  readonly query: string;
  readonly timeRange: AWSCloudWatchLogsTimeRange;
  readonly options: AWSCloudWatchLogsQueryOptions | undefined;
}

function row(fields: Readonly<Record<string, string>>): ReadonlyArray<GOLogsInsightsResultField> {
  return Object.entries(fields).map(([field, value]) => ({ field, value }));
}

function context(
  errorRows: ReadonlyArray<ReadonlyArray<GOLogsInsightsResultField>>,
  statusRows: ReadonlyArray<ReadonlyArray<GOLogsInsightsResultField>>,
  calls: QueryCall[],
  params: ReadonlyArray<readonly [string, string]> = [
    ['alarmDatetime', '2026-07-24T12:30:00.000Z'],
    ['alarmDatetimeEnd', '2026-07-24T13:00:00.000Z'],
    ['startTime', '2026-07-24T12:20:00.000Z'],
    ['endTime', '2026-07-24T13:05:00.000Z'],
  ],
): OperationalContext {
  return {
    executionId: 'test',
    startedAt: new Date('2026-07-24T12:00:00.000Z'),
    stepResults: new Map([['query-pn-address-manager', errorRows]]),
    vars: new Map(),
    params: new Map(params),
    services: withSameReaderAccounts(
      createTestServiceRegistry({
        cloudWatchLogs: {
          async queryWithStatistics(
            logGroups: ReadonlyArray<string>,
            query: string,
            timeRange: AWSCloudWatchLogsTimeRange,
            options?: AWSCloudWatchLogsQueryOptions,
          ): Promise<AWSCloudWatchLogsQueryResult> {
            calls.push({ logGroups, query, timeRange, options });
            await Promise.resolve();
            return {
              rows: statusRows,
              statistics: { bytesScanned: 100, recordsScanned: 20, recordsMatched: statusRows.length },
              queryExecutions: [],
            };
          },
        },
      }),
    ),
    recoveredErrors: [],
    reads: EMPTY_RUNBOOK_READS,
    readPolicy: 'partial',
  };
}

function step(): VerifyPostelBatchesStep {
  return new VerifyPostelBatchesStep({
    id: 'verify-postel-batches',
    label: 'Verify POSTEL batches',
    fromStep: 'query-pn-address-manager',
    logGroup: { account: SEND_ACCOUNTS.confinfo, name: '/aws/ecs/pn-address-manager' },
  });
}

describe('VerifyPostelBatchesStep', () => {
  it('uses the canonical SEND service profile in its execution trace', () => {
    const traceInfo = step().getTraceInfo(context([], [], []));

    assert.strictEqual(traceInfo['queryProfileId'], service.SEND_SERVICE_PROFILE.id);
    assert.strictEqual(traceInfo['queryKind'], 'postel-batch-recovery');
  });

  it('deduplicates impacted batch ids and never claims recovery while an error row has no batch', async () => {
    const calls: QueryCall[] = [];
    const result = await step().execute(
      context(
        [
          row({ trace_id: `batch_id:${BATCH_1}` }),
          row({ trace_id: `batch_id:${BATCH_1}` }),
          row({ trace_id: `batch_id:${BATCH_2}` }),
          row({ trace_id: '6a63111c94aaf72879ec053128003ec0' }),
        ],
        [row({ batchId: BATCH_1 }), row({ batchId: BATCH_2 }), row({ batchId: 'unrelated' })],
        calls,
      ),
    );

    assert.strictEqual(result.success, true);
    assert.deepStrictEqual(result.output?.impactedBatchIds, [BATCH_1, BATCH_2]);
    assert.deepStrictEqual(result.output?.workedBatchIds, [BATCH_1, BATCH_2]);
    assert.deepStrictEqual(result.output?.pendingBatchIds, []);
    assert.strictEqual(result.output?.allWorked, true);
    assert.strictEqual(result.vars?.['postelAllBatchesWorked'], 'unknown');
    assert.strictEqual(result.vars?.['postelUnverifiedRowCount'], '1');
    assert.strictEqual(result.vars?.['postelImpactedBatchCount'], '2');
    assert.strictEqual(result.next, undefined);

    assert.strictEqual(calls.length, 1);
    assert.deepStrictEqual(calls[0]?.logGroups, ['/aws/ecs/pn-address-manager']);
    assert.strictEqual(calls[0]?.query, POSTEL_WORKED_BATCH_QUERY);
    assert.strictEqual(calls[0]?.timeRange.start.toISOString(), '2026-07-24T12:20:00.000Z');
    assert.strictEqual(calls[0]?.timeRange.end.toISOString(), '2026-07-24T15:00:00.000Z');
    assert.deepStrictEqual(calls[0]?.options, {
      partialResults: true,
      logGroupResolutionMode: 'search-configured-profiles',
      paginateResults: true,
    });
  });

  it('covers the observed POSTEL recovery outliers with two hours after a single occurrence', async () => {
    const calls: QueryCall[] = [];
    const result = await step().execute(
      context([row({ trace_id: `batch_id:${BATCH_1}` })], [row({ batchId: BATCH_1 })], calls, [
        ['alarmDatetime', '2026-06-24T08:26:08.349Z'],
        ['startTime', '2026-06-24T08:16:08.349Z'],
        ['endTime', '2026-06-24T08:31:08.349Z'],
      ]),
    );

    assert.strictEqual(calls[0]?.timeRange.end.toISOString(), '2026-06-24T10:26:08.349Z');
    assert.strictEqual(result.vars?.['postelRecoveryAfterMinutes'], '120');
    assert.strictEqual(result.output?.allWorked, true);
  });

  it('reports pending batches and does not resolve when WORKED evidence is incomplete', async () => {
    const calls: QueryCall[] = [];
    const result = await step().execute(
      context(
        [row({ trace_id: `batch_id:${BATCH_1}` }), row({ trace_id: `batch_id:${BATCH_2}` })],
        [row({ batchId: BATCH_1 })],
        calls,
      ),
    );

    assert.strictEqual(result.output?.allWorked, false);
    assert.deepStrictEqual(result.output?.pendingBatchIds, [BATCH_2]);
    assert.strictEqual(result.vars?.['postelPendingBatchCount'], '1');
    assert.strictEqual(result.vars?.['postelAllBatchesWorked'], 'false');
  });

  it('skips the recovery query when no batch_id trace is available', async () => {
    const calls: QueryCall[] = [];
    const result = await step().execute(context([row({ trace_id: '6a63111c94aaf72879ec053128003ec0' })], [], calls));

    assert.deepStrictEqual(calls, []);
    assert.deepStrictEqual(result.output?.impactedBatchIds, []);
    assert.strictEqual(result.vars?.['postelAllBatchesWorked'], 'false');
    assert.strictEqual(result.vars?.['postelPendingBatchIds'], 'nessuno');
  });

  it('recognizes the recovery when all impacted batches are WORKED and still asks for the trace of the error', async () => {
    const queries: string[] = [];
    const errorMessage = '[DOWNSTREAM] Service POSTEL returned errors=503 Service Unavailable';
    const services = withSameReaderAccounts(
      createTestServiceRegistry({
        cloudWatchLogs: {
          async queryWithStatistics(
            _logGroups: ReadonlyArray<string>,
            query: string,
            _timeRange: AWSCloudWatchLogsTimeRange,
            _options?: AWSCloudWatchLogsQueryOptions,
          ): Promise<AWSCloudWatchLogsQueryResult> {
            queries.push(query);
            await Promise.resolve();
            const rows =
              query === POSTEL_WORKED_BATCH_QUERY
                ? [row({ batchId: BATCH_1 })]
                : [
                    row({
                      level: 'ERROR',
                      trace_id: `batch_id:${BATCH_1}`,
                      message: errorMessage,
                      '@message': errorMessage,
                    }),
                  ];
            return {
              rows,
              statistics: { bytesScanned: 100, recordsScanned: 20, recordsMatched: rows.length },
              queryExecutions: [],
            };
          },
        },
      }),
    );

    const result = await new RunbookEngine(new GOLogger()).execute(
      buildRunbook(),
      new Map([
        ['alarmName', 'pn-address-manager-POSTEL-downstream-detection-Alarm'],
        ['alarmDatetime', '2026-07-24T12:30:00.000Z'],
        ['alarmDatetimeEnd', '2026-07-24T13:00:00.000Z'],
        ['startTime', '2026-07-24T12:20:00.000Z'],
        ['endTime', '2026-07-24T13:05:00.000Z'],
      ]),
      services,
    );

    assert.strictEqual(result.status, 'completed');
    assert.deepStrictEqual(
      result.detections.map(({ knownError }) => knownError.code),
      ['SEND_DOWNSTREAM_PAMPOSTELDDA_POS-ALL-BAT-WOR-AFT-RET'],
    );
    assert.deepStrictEqual(
      result.trace.pipeline.map(({ stepId }) => stepId),
      ['prepare-service-section', 'query-pn-address-manager', 'verify-postel-batches', 'descend-pn-address-manager'],
    );
    // The trace step runs, but a batch_id is not a trace to query.
    assert.strictEqual(queries.length, 2);
  });
});
