import type { AWSCloudWatchLogsQueryService } from '@pagopa/go-aws/cloudwatch-logs/insights';

import type { AwsLogicalAccount } from '../../toolkits/common/accounts/AwsLogicalAccount.js';
import type { ResolvedAwsAccount } from '../../toolkits/common/accounts/ResolvedAwsAccount.js';
import type { AwsAccountsPort } from '../../toolkits/common/services/ports/AwsAccountsPort.js';

/** Account port of a test execution: one environment, every logical account read by the same fake reader. */
export class SameReaderAwsAccountsPort implements AwsAccountsPort {
  /**
   * @param reader - Fake reader of every logical account
   * @param env - Environment of the execution
   */
  constructor(
    private readonly reader: AWSCloudWatchLogsQueryService,
    private readonly env = 'prod',
  ) {}

  environment(): string {
    return this.env;
  }

  hasOccurrence(): boolean {
    return false;
  }

  resolve(account: AwsLogicalAccount): ResolvedAwsAccount {
    return { account, environment: this.env, accountId: '000000000000', region: 'eu-south-1' };
  }

  accountOfOccurrence(): AwsLogicalAccount | undefined {
    return undefined;
  }

  isOccurrenceOf(): boolean {
    return true;
  }

  async prepare(): Promise<void> {
    await Promise.resolve();
  }

  cloudWatchLogsFor(): AWSCloudWatchLogsQueryService {
    return this.reader;
  }

  resolvedAccounts(): ReadonlyArray<ResolvedAwsAccount> {
    return [];
  }

  bindToOccurrence(): AwsAccountsPort {
    return this;
  }
}
