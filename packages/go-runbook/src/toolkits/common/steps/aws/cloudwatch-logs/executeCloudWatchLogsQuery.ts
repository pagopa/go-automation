import type {
  AWSCloudWatchLogsQueryService,
  AWSCloudWatchLogsQueryExecution,
  AWSCloudWatchLogsQueryOptions,
  AWSCloudWatchLogsQueryResult,
} from '@pagopa/go-aws/cloudwatch-logs/insights';
import { formatBytes } from '@pagopa/go-common/utils';

import type { TimeRange } from '../../../time/TimeRange.js';
import type { OperationalContext } from '../../../services/OperationalContext.js';
import type { CloudWatchLogsStepDiagnostics } from '../../../telemetry/CloudWatchLogsStepDiagnostics.js';
import { queryCoverage, queryRowLimit } from './queryCoverage.js';
import type { ExecutedCloudWatchLogsQuery } from './ExecutedCloudWatchLogsQuery.js';
import { CLOUDWATCH_LOGS_SOURCE } from './CLOUDWATCH_LOGS_SOURCE.js';
import type { AccountLogGroup } from '../../../accounts/AccountLogGroup.js';
import { AwsAccountError } from '../../../accounts/AwsAccountError.js';
import {
  describeAccountLogGroup,
  isAccountLogGroup,
  resolveAccountLogGroup,
} from '../../../accounts/accountLogGroups.js';

/**
 * Runs a Logs Insights read of a runbook step through the context's reader, with partial results when the context's
 * read policy is `partial` (an alarm analysis); with the `strict` policy of a procedure a failed read throws.
 *
 * - The rows of the physical queries and pages that answered are returned, with their diagnostics.
 * - What was not read becomes coverage: a query at its row limit or with unread pages is `saturated`, a failed page or
 *   a read that failed after every candidate is `unavailable` (see `queryCoverage`).
 * - When no read answered at all, the error of the first failure is thrown, as without partial results: a step that
 *   could not read anything still fails.
 * - A reader without statistics returns its rows; reaching the query limit is then `saturated`.
 *
 * The read carries the abort signal of the context. Cancellation and configuration errors of the target always throw.
 *
 * @param context - Context of the step, whose `cloudWatchLogs` service runs the read
 * @param logGroups - Log groups to read: bare names in the account of the context, or log groups with their account,
 *   read in that account with their name in the execution environment
 * @param query - Logs Insights query
 * @param timeRange - Time range of the read
 * @param options - Options of the read, without the signal; `partialResults` follows the read policy of the context
 *   unless the caller sets it
 * @returns The rows, the diagnostics and the coverage of the read
 * @throws Error when no read answered, or on cancellation and target configuration errors
 *
 * @example
 * ```typescript
 * const { rows, coverage } = await executeCloudWatchLogsQuery(context, ['/aws/ecs/pn-delivery'], query, range, {});
 * ```
 */
export async function executeCloudWatchLogsQuery(
  context: OperationalContext,
  logGroups: ReadonlyArray<string | AccountLogGroup>,
  query: string,
  timeRange: TimeRange,
  options: Omit<AWSCloudWatchLogsQueryOptions, 'signal'>,
): Promise<ExecutedCloudWatchLogsQuery> {
  const { service, names } = readerOf(context, logGroups);
  try {
    const signal = context.signal === undefined ? {} : { signal: context.signal };

    if (service.queryWithStatistics !== undefined) {
      // Partial reads only where the execution keeps partial evidence (an alarm analysis); a procedure reads strictly.
      const partialResults = context.readPolicy === 'partial';
      const result = await service.queryWithStatistics(names, query, timeRange, {
        partialResults,
        ...options,
        ...signal,
      });
      const failedReads = result.failedReads ?? [];
      // Nothing answered: the read failed as a whole, exactly as without partial results.
      const firstFailure = failedReads[0];
      if (result.queryExecutions.length === 0 && firstFailure !== undefined) throw firstFailure.error;
      const cloudWatchLogs = toCloudWatchLogsDiagnostics(result);
      logQueryStatistics(context, cloudWatchLogs);
      return {
        rows: result.rows,
        diagnostics: { cloudWatchLogs },
        coverage: queryCoverage(query, withRowCounts(result), failedReads),
      };
    }

    const rows = await service.query(names, query, timeRange, { ...options, ...signal });
    return {
      rows,
      coverage:
        rows.length >= queryRowLimit(query) ? [{ source: names.join(', '), complete: false, reason: 'saturated' }] : [],
    };
  } catch (error: unknown) {
    // Counted once here, whatever the caller makes of the error: a failed read has no statistics.
    if (context.signal?.aborted !== true) {
      const failures = context.readFailures;
      failures?.set(CLOUDWATCH_LOGS_SOURCE, (failures.get(CLOUDWATCH_LOGS_SOURCE) ?? 0) + 1);
    }
    throw error;
  }
}

/**
 * The reader and the names of a read: the reader of the context for bare names; for log groups with their account,
 * the reader of that account and the names in the execution environment.
 *
 * @throws AwsAccountError when a log group does not list the environment
 * @throws Error without the account port, or when the read mixes bare names and accounts or reads two accounts
 */
function readerOf(
  context: OperationalContext,
  logGroups: ReadonlyArray<string | AccountLogGroup>,
): { readonly service: AWSCloudWatchLogsQueryService; readonly names: ReadonlyArray<string> } {
  const withAccount = logGroups.filter(isAccountLogGroup);
  if (withAccount.length === 0)
    return {
      service: context.services.cloudWatchLogs,
      names: logGroups.filter((logGroup) => typeof logGroup === 'string'),
    };
  if (withAccount.length !== logGroups.length) {
    throw new Error(
      `A read mixes log groups with and without their AWS account: ${logGroups.map(describeAccountLogGroup).join(', ')}`,
    );
  }
  const port = context.services.awsAccounts;
  if (port === undefined) throw new Error('the account port is required to read log groups of logical accounts');
  const environment = port.environment();
  const resolved = withAccount.map((logGroup) => {
    const inEnvironment = resolveAccountLogGroup(logGroup, environment);
    if (inEnvironment === undefined) {
      throw new AwsAccountError(
        'AWS_ACCOUNT_ENVIRONMENT_NOT_ALLOWED',
        `Log group ${describeAccountLogGroup(logGroup)} has no name in ${environment}`,
      );
    }
    return inEnvironment;
  });
  const accounts = new Set(resolved.map((logGroup) => logGroup.account));
  const [account] = accounts;
  if (account === undefined || accounts.size > 1) {
    throw new Error(`A read reads one AWS account, not ${[...accounts].join(' and ')}`);
  }
  return { service: port.cloudWatchLogsFor(account), names: resolved.map((logGroup) => logGroup.name) };
}

/**
 * The executions of a result, each with its row count: a reader that does not report it per query, with a
 * single execution, returned all the rows from that one.
 */
function withRowCounts(result: AWSCloudWatchLogsQueryResult): ReadonlyArray<AWSCloudWatchLogsQueryExecution> {
  const [only, ...others] = result.queryExecutions;
  if (only === undefined || others.length > 0 || only.rowsReturned !== undefined) return result.queryExecutions;
  return [{ ...only, rowsReturned: result.rows.length }];
}

function toCloudWatchLogsDiagnostics(result: AWSCloudWatchLogsQueryResult): CloudWatchLogsStepDiagnostics {
  return {
    rowsReturned: result.rows.length,
    statistics: result.statistics,
    queryExecutions: result.queryExecutions,
  };
}

function logQueryStatistics(context: OperationalContext, diagnostics: CloudWatchLogsStepDiagnostics): void {
  const stats = diagnostics.statistics;
  const queryIds = diagnostics.queryExecutions.map((execution) => execution.queryId).join(', ');
  const querySuffix = queryIds === '' ? '' : `, queryIds=${queryIds}`;
  const rowsReturned = `${diagnostics.rowsReturned}${querySuffix}`;
  const bytesFormatted = formatBytes(stats.bytesScanned);

  context.services.reporter.add(
    { label: `Query bytes stats: bytesScanned=${stats.bytesScanned} (${bytesFormatted})` },
    {
      label: `Query record stats: recordsScanned=${stats.recordsScanned}, recordsMatched=${stats.recordsMatched}, rowsReturned=${rowsReturned}`,
    },
  );
}
