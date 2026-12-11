import type { RunbookContext, Step, StepKind, StepResult } from '../../../../../engine/index.js';
import { ApiGwReporter } from '../reporting/ApiGwReporter.js';
import type { AccountLogGroup } from '../../../accounts/AccountLogGroup.js';
import { logGroupNameIn } from '../../../accounts/accountLogGroups.js';

/**
 * Configuration for {@link PrepareApiGwSectionStep}.
 */
export interface PrepareApiGwSectionConfig {
  /** Unique step identifier */
  readonly id: string;
  /** Human-readable label */
  readonly label: string;
  /** API Gateway log group displayed in the section header */
  readonly apiGwLogGroup: string | AccountLogGroup;
}

/**
 * Opens the API Gateway section of the report with its log group.
 */
export class PrepareApiGwSectionStep implements Step<undefined> {
  readonly id: string;
  readonly label: string;
  readonly kind: StepKind = 'control';

  private readonly apiGwLogGroup: string | AccountLogGroup;

  constructor(config: PrepareApiGwSectionConfig) {
    this.id = config.id;
    this.label = config.label;
    this.apiGwLogGroup = config.apiGwLogGroup;
  }

  // eslint-disable-next-line @typescript-eslint/require-await
  async execute(context: RunbookContext): Promise<StepResult<undefined>> {
    new ApiGwReporter(context.services.reporter).sectionPrepare(logGroupNameIn(this.apiGwLogGroup, context.params));
    return { success: true };
  }
}
