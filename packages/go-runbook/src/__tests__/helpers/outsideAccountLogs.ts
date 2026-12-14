import type { AWSCloudWatchLogsQueryService } from '@pagopa/go-aws/cloudwatch-logs/insights';

/**
 * The plain CloudWatch Logs reader of a SEND test: every SEND log group is read in its own account, so a read here is
 * a log group read outside its account. It records the log groups and fails.
 *
 * @returns The reader and the log groups read through it
 */
export function outsideAccountLogs(): {
  readonly service: AWSCloudWatchLogsQueryService;
  readonly reads: ReadonlyArray<string>;
} {
  const reads: string[] = [];
  const refuse = async (logGroups: ReadonlyArray<string>): Promise<never> => {
    await Promise.resolve();
    reads.push(...logGroups);
    throw new Error(`Read outside the account of its log group: ${logGroups.join(', ')}`);
  };
  const service: AWSCloudWatchLogsQueryService = {
    forTarget: () => service,
    forExecution: () => service,
    getConfiguredSources: () => [],
    query: refuse,
    queryWithStatistics: refuse,
  };
  return { service, reads };
}
