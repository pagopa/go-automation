import type { ServiceRegistry } from '../../toolkits/common/services/ServiceRegistry.js';
import { outsideAccountLogs } from './outsideAccountLogs.js';
import { SameReaderAwsAccountsPort } from './SameReaderAwsAccountsPort.js';

/**
 * Services of a test with an account port that reads every logical account with the test's CloudWatch Logs reader.
 *
 * @param services - Services of the test
 * @param environment - Environment of the execution
 * @returns The services with the account port
 */
export function withSameReaderAccounts(services: ServiceRegistry, environment = 'prod'): ServiceRegistry {
  return {
    ...services,
    cloudWatchLogs: outsideAccountLogs().service,
    awsAccounts: new SameReaderAwsAccountsPort(services.cloudWatchLogs, environment),
  };
}
