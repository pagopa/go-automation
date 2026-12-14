import type { AWSActiveOperationRegistry } from '@pagopa/go-aws';
import type { AWSCloudWatchLogsQueryService } from '@pagopa/go-aws/cloudwatch-logs/insights';
import type {
  AwsAccountsOccurrence,
  AwsAccountsPort,
  AwsLogicalAccount,
  ResolvedAwsAccount,
} from '@pagopa/go-runbook/toolkits/common';

import type { QuerySink } from '../types/QuerySink.js';

/**
 * The account port of a run, unchanged except for its readers: the reader of every logical account records its reads
 * under the scope `account:<logical account>`.
 */
export class RecordingAccountsPort implements AwsAccountsPort {
  constructor(
    private readonly inner: AwsAccountsPort,
    private readonly sink: QuerySink,
    private readonly wrap: (
      inner: AWSCloudWatchLogsQueryService,
      scope: string,
      sink: QuerySink,
    ) => AWSCloudWatchLogsQueryService,
  ) {}

  environment(): string {
    return this.inner.environment();
  }

  hasOccurrence(): boolean {
    return this.inner.hasOccurrence();
  }

  resolve(account: AwsLogicalAccount): ResolvedAwsAccount {
    return this.inner.resolve(account);
  }

  accountOfOccurrence(accounts: ReadonlyArray<AwsLogicalAccount>): AwsLogicalAccount | undefined {
    return this.inner.accountOfOccurrence(accounts);
  }

  isOccurrenceOf(product: string): boolean {
    return this.inner.isOccurrenceOf(product);
  }

  async prepare(accounts: ReadonlyArray<AwsLogicalAccount>): Promise<void> {
    await this.inner.prepare(accounts);
  }

  cloudWatchLogsFor(account: AwsLogicalAccount): AWSCloudWatchLogsQueryService {
    return this.wrap(this.inner.cloudWatchLogsFor(account), `account:${account}`, this.sink);
  }

  resolvedAccounts(): ReadonlyArray<ResolvedAwsAccount> {
    return this.inner.resolvedAccounts();
  }

  bindToOccurrence(occurrence: AwsAccountsOccurrence, activeOperations: AWSActiveOperationRegistry): AwsAccountsPort {
    return new RecordingAccountsPort(this.inner.bindToOccurrence(occurrence, activeOperations), this.sink, this.wrap);
  }
}
