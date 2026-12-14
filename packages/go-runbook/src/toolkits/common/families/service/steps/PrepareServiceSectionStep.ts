import type { RunbookContext, Step, StepKind, StepResult } from '../../../../../engine/index.js';
import type { AccountLogGroup } from '../../../accounts/AccountLogGroup.js';
import { logGroupNameIn } from '../../../accounts/accountLogGroups.js';

export interface PrepareServiceSectionConfig {
  readonly id: string;
  readonly label: string;
  readonly serviceName: string;
  readonly logGroup: string | AccountLogGroup;
}

/**
 * Opens the section of a service in the report with its log group.
 */
export class PrepareServiceSectionStep implements Step<void> {
  readonly id: string;
  readonly label: string;
  readonly kind: StepKind = 'control';

  private readonly serviceName: string;
  private readonly logGroup: string | AccountLogGroup;

  constructor(config: PrepareServiceSectionConfig) {
    this.id = config.id;
    this.label = config.label;
    this.serviceName = config.serviceName;
    this.logGroup = config.logGroup;
  }

  // eslint-disable-next-line @typescript-eslint/require-await
  async execute(context: RunbookContext): Promise<StepResult<void>> {
    context.services.reporter.section(`Servizio: ${this.serviceName}`);
    const logGroup = logGroupNameIn(this.logGroup, context.params);
    context.services.reporter.add({ label: `Log group: ${logGroup}` });

    // A log group with its account has its name only in the execution: the fallback of the runbook reads it here.
    return {
      success: true,
      output: undefined,
      ...(typeof this.logGroup === 'string' ? {} : { vars: { serviceLogGroup: logGroup } }),
    };
  }
}
