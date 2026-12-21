import { readRowField } from '@pagopa/go-aws/cloudwatch-logs/insights';
import { getErrorMessage } from '@pagopa/go-common/errors';

import {
  executeStep,
  readStepOutput,
  type RunbookContext,
  type Step,
  type StepResult,
} from '../../../../../engine/index.js';
import { ALARM_TIME_RANGE } from '../../../../common/time/ALARM_TIME_RANGE.js';
import { resolveTimeRange } from '../../../../common/time/resolveTimeRange.js';
import type { AccountLogGroup } from '../../../../common/accounts/AccountLogGroup.js';
import { SEND_API_GW_STEP_IDS } from '../builders/SEND_API_GW_STEP_IDS.js';
import type { CloudWatchLogsBatchedReadResult } from '../../../../common/steps/aws/cloudwatch-logs/CloudWatchLogsBatchedReadResult.js';
import { endsCloudWatchLogsRead } from '../../../../common/steps/aws/cloudwatch-logs/endsCloudWatchLogsRead.js';
import { logRowIdentity } from '../../../../common/steps/aws/cloudwatch-logs/logRowIdentity.js';
import { readCloudWatchLogsBatches } from '../../../../common/steps/aws/cloudwatch-logs/readCloudWatchLogsBatches.js';
import { SEARCH_CONFIGURED_PROFILES_QUERY_OPTIONS } from '../../../../common/steps/aws/cloudwatch-logs/SEARCH_CONFIGURED_PROFILES_QUERY_OPTIONS.js';
import type { CloudWatchLogsRows } from '../../../../common/steps/aws/cloudwatch-logs/CloudWatchLogsRows.js';
import { OperationalStep } from '../../../../common/steps/OperationalStep.js';
import type { OperationalContext } from '../../../../common/services/OperationalContext.js';
import type { OperationalServiceName } from '../../../../common/services/OperationalServiceName.js';
import type { AwsAccountSelection } from '../../../../common/accounts/AwsAccountSelection.js';
import type { LogTarget } from '../../../../common/accounts/LogTarget.js';
import {
  accountSelectionsOf,
  logGroupNameIn,
  logReadServices,
  logTargetsOf,
} from '../../../../common/accounts/accountLogGroups.js';

/** Invocation ids per query: more ids are read with more queries. */
const MAX_REQUEST_IDS_PER_QUERY = 100;

/** The Lambda a step reads, and the access-log field that carries the id of its invocations. */
export interface QueryApiGwLambdaLogsConfig {
  readonly id: string;
  readonly label: string;
  readonly logGroup: AccountLogGroup;
  readonly requestIdField: 'authorizerRequestId' | 'integrationRequestId';
  readonly pathPattern?: RegExp;
}

/**
 * Reads Lambda evidence only for invocation IDs carried by failed API requests, a query per batch of ids. A batch
 * that cannot be read is unavailable for its ids; when no batch answers the read is `unavailable`.
 *
 * The ids come from the access-log rows the step sees: every request in error when it runs before the error tree, the
 * rows of one request when it runs on a node. With `pathPattern`, only the requests on those paths: the Lambda is
 * the integration of some routes only.
 *
 * @example
 * ```typescript
 * const step = new QueryApiGwLambdaLogsStep({
 *   id: 'query-pn-oidcLambda',
 *   label: 'Log pn-oidcLambda',
 *   logGroup: { account: SEND_ACCOUNTS.core, name: '/aws/lambda/pn-oidcLambda' },
 *   requestIdField: 'integrationRequestId',
 * });
 * ```
 */
export class QueryApiGwLambdaLogsStep extends OperationalStep<CloudWatchLogsRows> implements Step<CloudWatchLogsRows> {
  readonly id: string;
  readonly label: string;
  readonly kind = 'data' as const;

  private readonly pathPattern: RegExp | undefined;

  constructor(private readonly config: QueryApiGwLambdaLogsConfig) {
    super();
    this.id = config.id;
    this.label = config.label;
    this.pathPattern =
      config.pathPattern === undefined ? undefined : new RegExp(config.pathPattern.source, config.pathPattern.flags);
  }

  /**
   * Log group and identifier mode of the read, for the execution trace.
   *
   * @param context - Runbook context with the environment parameters
   * @returns The trace fields of the step
   */
  getTraceInfo(context: RunbookContext): Readonly<Record<string, unknown>> {
    return {
      logGroups: [logGroupNameIn(this.config.logGroup, context.params)],
      identifierMode: 'request-id',
      queryKind: 'lambda-invocation',
    };
  }

  /**
   * Operational services this step uses.
   *
   * @returns The required service names
   */
  override requiredServices(): ReadonlyArray<OperationalServiceName> {
    return logReadServices([this.config.logGroup]);
  }

  /**
   * Account of the Lambda log group.
   *
   * @returns The account selection of the step
   */
  override accountSelections(): ReadonlyArray<AwsAccountSelection> {
    return accountSelectionsOf(this.id, [this.config.logGroup]);
  }

  /**
   * Log group the step reads.
   *
   * @returns The log target of the step
   */
  override logTargets(): ReadonlyArray<LogTarget> {
    return logTargetsOf(this.id, [this.config.logGroup]);
  }

  /**
   * Reads the Lambda rows of the invocations of the failed requests. The gaps of the read name the API Gateway request
   * of each invocation, the id its error-tree node is correlated by.
   *
   * @param context - Operational context with the access-log output
   * @returns The rows of those invocations; `no-request-id` without ids, `unavailable` when no batch answers
   */
  override async execute(context: OperationalContext): Promise<StepResult<CloudWatchLogsRows>> {
    return executeStep(context, this.label, async () => {
      const upstream = readStepOutput<CloudWatchLogsRows>(context, SEND_API_GW_STEP_IDS.accessLog);
      if (!upstream.ok) return upstream.failure;
      const ids = new Set<string>();
      const gatewayRequestIds = new Map<string, string>();
      for (const row of upstream.value) {
        // A global or sticky pattern carries lastIndex from one path to the next.
        if (this.pathPattern !== undefined) this.pathPattern.lastIndex = 0;
        if (this.pathPattern?.test(readRowField(row, 'path') ?? '') === false) continue;
        const field = this.config.requestIdField === 'authorizerRequestId' ? 'authorizerStatus' : 'status';
        const status = Number(readRowField(row, field));
        const id = readRowField(row, this.config.requestIdField) ?? '';
        if (
          Number.isNaN(status) ||
          status < 400 ||
          !/^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i.test(id)
        )
          continue;
        ids.add(id);
        const gatewayRequestId = readRowField(row, 'requestId');
        if (gatewayRequestId !== undefined && !gatewayRequestIds.has(id)) gatewayRequestIds.set(id, gatewayRequestId);
      }
      if (ids.size === 0) return { success: true, output: [], vars: { [this.id]: 'no-request-id' } };
      const timeRange = resolveTimeRange(context, ALARM_TIME_RANGE);
      let read: CloudWatchLogsBatchedReadResult;
      try {
        read = await readCloudWatchLogsBatches(context, {
          logGroups: [this.config.logGroup],
          timeRange,
          options: SEARCH_CONFIGURED_PROFILES_QUERY_OPTIONS,
          items: [...ids],
          batchSize: MAX_REQUEST_IDS_PER_QUERY,
          query: (batch) =>
            `fields @timestamp, @requestId, @message\n| filter @requestId in [${batch.map((id) => `'${id}'`).join(', ')}]\n| sort @timestamp asc\n| limit 10000`,
          identifier: (id) => ({ kind: 'requestId', value: gatewayRequestIds.get(id) ?? id }),
          belongs: (row, id) => readRowField(row, '@requestId') === id,
          rowIdentity: logRowIdentity,
        });
      } catch (error: unknown) {
        if (endsCloudWatchLogsRead(context, error)) throw error;
        const reason = getErrorMessage(error);
        return {
          success: true,
          output: [],
          vars: { [this.id]: 'unavailable', [`${this.id}-reason`]: reason },
          coverage: [
            {
              source: logGroupNameIn(this.config.logGroup, context.params),
              complete: false,
              reason: 'unavailable',
              detail: reason,
            },
          ],
        };
      }
      // Recheck returned identifiers so unrelated Lambda errors cannot match a case.
      const rows = read.rows.filter((row) => ids.has(readRowField(row, '@requestId') ?? ''));
      context.services.reporter.add({ label: `${this.label}: ${String(rows.length)} righe correlate` });
      return {
        success: true,
        output: rows,
        vars: { [this.id]: 'queried' },
        ...(read.diagnostics !== undefined ? { diagnostics: read.diagnostics } : {}),
        ...(read.coverage.length > 0 ? { coverage: read.coverage } : {}),
      };
    });
  }
}
