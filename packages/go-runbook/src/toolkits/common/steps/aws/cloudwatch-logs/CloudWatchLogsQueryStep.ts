import type { AWSCloudWatchLogsLogGroupResolutionMode } from '@pagopa/go-aws/cloudwatch-logs/insights';
import { omitUndefined } from '@pagopa/go-common/utils';
import type { RunbookContext, Step, StepKind, StepResult } from '../../../../../engine/index.js';
import { interpolatePlaceholders } from '../../../../../engine/internal.js';
import { executeStep } from '../../../../../engine/index.js';
import type { TimeRangeFromParams } from '../../../time/TimeRangeFromParams.js';
import { resolveTimeRange } from '../../../time/resolveTimeRange.js';
import { executeCloudWatchLogsQuery } from './executeCloudWatchLogsQuery.js';
import { mergeCloudWatchLogsDiagnostics } from './mergeCloudWatchLogsDiagnostics.js';
import { OperationalStep } from '../../OperationalStep.js';
import type { OperationalContext } from '../../../services/OperationalContext.js';
import type { OperationalServiceName } from '../../../services/OperationalServiceName.js';
import type { CloudWatchLogsRows } from './CloudWatchLogsRows.js';

export type { TimeRangeFromParams } from '../../../time/TimeRangeFromParams.js';

import type { AccountLogGroup } from '../../../accounts/AccountLogGroup.js';
import type { AwsAccountSelection } from '../../../accounts/AwsAccountSelection.js';
import type { LogTarget } from '../../../accounts/LogTarget.js';
import {
  accountSelectionOf,
  accountSelectionsOf,
  logGroupNameIn,
  logReadServices,
  logTargetsOf,
} from '../../../accounts/accountLogGroups.js';
/**
 * Configuration for the CloudWatch Logs Insights query step.
 */
export interface CloudWatchLogsQueryConfig {
  /** Unique step identifier */
  readonly id: string;
  /** Human-readable label for logs and UI */
  readonly label: string;
  /** Log group names to query */
  readonly logGroups: ReadonlyArray<string | AccountLogGroup>;
  /** CloudWatch Logs Insights query string (supports {{params.xxx}} and {{vars.xxx}} templates) */
  readonly query: string;
  /** Query used only after a successful first query returns no rows. */
  readonly emptyResultFallbackQuery?: string;
  /** Parameter names to resolve start/end dates from context.params */
  readonly timeRangeFromParams: TimeRangeFromParams;
  /**
   * Metadati arbitrari aggiunti al payload di `getTraceInfo`. Lo spread
   * avviene PRIMA dei campi canonici (`query`, `logGroups`, `timeRange`)
   * così le chiavi riservate non possono essere sovrascritte
   * accidentalmente.
   *
   * Usato dai builder del modulo `apigw` per propagare i metadata
   * cross-prodotto (`queryProfileId`, `queryKind`, `identifierMode`) anche
   * agli step costruiti via questa factory generica.
   */
  readonly traceMetadata?: Readonly<Record<string, unknown>>;
  /**
   * Strategia di risoluzione del log group passata al servizio
   * CloudWatch Logs. Quando assente, il servizio applica il proprio
   * default (`'default-profile-only'`).
   */
  readonly logGroupResolutionMode?: AWSCloudWatchLogsLogGroupResolutionMode;
  /**
   * Abilita la paginazione dei risultati CloudWatch Logs Insights per
   * questo step. Default `false`.
   */
  readonly paginateResults?: boolean;
}

/**
 * Data step that executes a CloudWatch Logs Insights query.
 * Resolves the time range from context parameters and interpolates template variables in the query.
 *
 * @example
 * ```typescript
 * const step = new CloudWatchLogsQueryStep({
 *   id: 'fetch-errors',
 *   label: 'Fetch error logs',
 *   logGroups: ['/aws/lambda/my-function'],
 *   query: 'fields @timestamp, @message | filter @message like /{{vars.errorPattern}}/',
 *   timeRangeFromParams: { start: 'startDate', end: 'endDate' },
 * });
 * ```
 */
export class CloudWatchLogsQueryStep extends OperationalStep<CloudWatchLogsRows> implements Step<CloudWatchLogsRows> {
  readonly id: string;
  readonly label: string;
  readonly kind: StepKind = 'data';

  private readonly logGroups: ReadonlyArray<string | AccountLogGroup>;
  private readonly query: string;
  private readonly emptyResultFallbackQuery: string | undefined;
  private readonly timeRangeFromParams: TimeRangeFromParams;
  private readonly traceMetadata: Readonly<Record<string, unknown>> | undefined;
  private readonly logGroupResolutionMode: AWSCloudWatchLogsLogGroupResolutionMode | undefined;
  private readonly paginateResults: boolean | undefined;

  constructor(config: CloudWatchLogsQueryConfig) {
    super();
    this.id = config.id;
    this.label = config.label;
    accountSelectionOf(config.id, config.logGroups);
    this.logGroups = config.logGroups;
    this.query = config.query;
    this.emptyResultFallbackQuery = config.emptyResultFallbackQuery;
    this.timeRangeFromParams = config.timeRangeFromParams;
    this.traceMetadata = config.traceMetadata;
    this.logGroupResolutionMode = config.logGroupResolutionMode;
    this.paginateResults = config.paginateResults;
  }

  /**
   * Returns resolved query and log group configuration for the execution trace.
   *
   * @param context - The runbook execution context
   * @returns Trace info with resolved query, log groups, and time range
   */
  getTraceInfo(context: RunbookContext): Readonly<Record<string, unknown>> {
    const interpolatedQuery = interpolatePlaceholders(this.query, context);
    const startStr = context.params.get(this.timeRangeFromParams.start);
    const endStr = context.params.get(this.timeRangeFromParams.end);

    // `traceMetadata` viene spread PRIMA dei campi canonici (`query`,
    // `logGroups`, `timeRange`) così le chiavi riservate non possono
    // essere sovrascritte accidentalmente da un metadata mal-formato.
    return {
      ...(this.traceMetadata ?? {}),
      query: interpolatedQuery,
      ...(this.emptyResultFallbackQuery !== undefined
        ? { emptyResultFallbackQuery: interpolatePlaceholders(this.emptyResultFallbackQuery, context) }
        : {}),
      logGroups: this.logGroups.map((logGroup) => logGroupNameIn(logGroup, context.params)),
      timeRange: { start: startStr ?? null, end: endStr ?? null },
    };
  }

  /**
   * Operational services this step uses.
   *
   * @returns The required service names
   */
  override requiredServices(): ReadonlyArray<OperationalServiceName> {
    return logReadServices(this.logGroups);
  }

  override accountSelections(): ReadonlyArray<AwsAccountSelection> {
    return accountSelectionsOf(this.id, this.logGroups);
  }

  override logTargets(): ReadonlyArray<LogTarget> {
    return logTargetsOf(this.id, this.logGroups);
  }

  /**
   * Executes the CloudWatch Logs Insights query against the configured log groups.
   *
   * @param context - The runbook execution context
   * @returns Step result containing an array of result rows
   */
  override async execute(context: OperationalContext): Promise<StepResult<CloudWatchLogsRows>> {
    return executeStep(context, 'CloudWatch Logs query', async () => {
      const timeRange = resolveTimeRange(context, this.timeRangeFromParams);
      const interpolatedQuery = interpolatePlaceholders(this.query, context);

      const options = omitUndefined({
        logGroupResolutionMode: this.logGroupResolutionMode,
        paginateResults: this.paginateResults,
      });
      const initial = await executeCloudWatchLogsQuery(context, this.logGroups, interpolatedQuery, timeRange, options);
      const result =
        initial.rows.length === 0 && this.emptyResultFallbackQuery !== undefined
          ? await executeCloudWatchLogsQuery(
              context,
              this.logGroups,
              interpolatePlaceholders(this.emptyResultFallbackQuery, context),
              timeRange,
              options,
            )
          : initial;
      // The fallback runs only on an empty result: the merged rows are those of the fallback.
      const diagnostics =
        result === initial
          ? result.diagnostics
          : mergeCloudWatchLogsDiagnostics([initial.diagnostics, result.diagnostics]);

      const coverage = result === initial ? initial.coverage : [...initial.coverage, ...result.coverage];
      return {
        success: true,
        output: result.rows,
        ...(diagnostics !== undefined ? { diagnostics } : {}),
        ...(coverage.length > 0 ? { coverage } : {}),
      };
    });
  }
}
