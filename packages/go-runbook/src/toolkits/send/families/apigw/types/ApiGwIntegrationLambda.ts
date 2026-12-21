import type { AccountLogGroup } from '../../../../common/accounts/AccountLogGroup.js';

/** The Lambda that integrates the API, read by the `integrationRequestId` of each request in error. */
export interface ApiGwIntegrationLambda {
  readonly name: string;
  readonly logGroup: AccountLogGroup;
}
