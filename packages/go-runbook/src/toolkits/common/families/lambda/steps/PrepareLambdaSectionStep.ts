import type { RunbookContext, Step, StepKind, StepResult } from '../../../../../engine/index.js';
import { LambdaReporter } from '../reporting/LambdaReporter.js';
import type { AccountLogGroup } from '../../../accounts/AccountLogGroup.js';
import { logGroupNameIn } from '../../../accounts/accountLogGroups.js';

/**
 * Configuration for {@link PrepareLambdaSectionStep}.
 */
export interface PrepareLambdaSectionConfig {
  readonly id: string;
  readonly label: string;
  readonly lambdaName: string;
  readonly logGroup: string | AccountLogGroup;
  readonly eventSource?: string;
  /** Configured Lambda timeout in ms, surfaced as `lambdaConfiguredTimeoutMs`. */
  readonly configuredTimeoutMs?: number;
}

/**
 * Prints the Lambda preparation banner and seeds the canonical
 * `lambdaFunctionName` / `lambdaLogGroup` / `lambdaEventSource` vars (and
 * `lambdaConfiguredTimeoutMs` when configured) so they are available even when
 * the error scan returns no rows.
 */
export class PrepareLambdaSectionStep implements Step<undefined> {
  readonly id: string;
  readonly label: string;
  readonly kind: StepKind = 'control';

  private readonly lambdaName: string;
  private readonly logGroup: string | AccountLogGroup;
  private readonly eventSource: string;
  private readonly configuredTimeoutMs: number | undefined;

  constructor(config: PrepareLambdaSectionConfig) {
    this.id = config.id;
    this.label = config.label;
    this.lambdaName = config.lambdaName;
    this.logGroup = config.logGroup;
    this.eventSource = config.eventSource ?? '';
    this.configuredTimeoutMs = config.configuredTimeoutMs;
  }

  // eslint-disable-next-line @typescript-eslint/require-await
  async execute(context: RunbookContext): Promise<StepResult<undefined>> {
    const logGroup = logGroupNameIn(this.logGroup, context.params);
    new LambdaReporter(context.services.reporter).sectionPrepare(this.lambdaName, logGroup, this.eventSource);
    return {
      success: true,
      vars: {
        lambdaFunctionName: this.lambdaName,
        lambdaLogGroup: logGroup,
        lambdaEventSource: this.eventSource,
        ...(this.configuredTimeoutMs !== undefined
          ? { lambdaConfiguredTimeoutMs: String(this.configuredTimeoutMs) }
          : {}),
      },
    };
  }
}
