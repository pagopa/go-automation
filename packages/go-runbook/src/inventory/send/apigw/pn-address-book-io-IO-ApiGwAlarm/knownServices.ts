/**
 * Constants for the pn-address-book-io-IO-ApiGwAlarm runbook.
 *
 * Declarative data only — the pipeline that consumes these constants is
 * built by {@link apigw.createSendApiGwAlarmRunbook}.
 */

import { type apigw, SEND_ACCOUNTS, type AccountLogGroup } from '../../../../toolkits/send/index.js';

/** API Gateway AccessLog log group for pn-address-book-io public API */
export const API_GW_LOG_GROUP: AccountLogGroup = {
  account: SEND_ACCOUNTS.core,
  name: {
    prod: 'pn-user-attributes-microsvc-prod-AddressBookMicroservicePublicIoAPI-1C6CG6ZRGH1WD-PublicApiLogGroup-bYfVwP3QLlF0',
    uat: 'pn-user-attributes-microsvc-uat-AddressBookMicroservicePublicIoAPI-15DLQGIHNDIZN-PublicApiLogGroup-WxZkY5Wu3OQ1',
  },
};

/**
 * Entry service: the trace always lands on pn-user-attributes first.
 */
export const ENTRY_SERVICE: apigw.ApiGwService = {
  name: 'pn-user-attributes',
  logGroup: { account: SEND_ACCOUNTS.core, name: '/aws/ecs/pn-user-attributes' },
  varPrefix: 'userAttributes',
};

/**
 * Additional microservices reachable from {@link ENTRY_SERVICE} through
 * known URLs. Order is irrelevant: each service is entered only when a
 * matching {@link apigw.KnownUrl} is observed in the upstream logs.
 */
export const REACHABLE_SERVICES: ReadonlyArray<apigw.ApiGwService> = [
  {
    name: 'pn-data-vault',
    logGroup: { account: SEND_ACCOUNTS.confinfo, name: '/aws/ecs/pn-data-vault-sep' },
    varPrefix: 'dataVault',
  },
  {
    name: 'pn-external-registries',
    logGroup: { account: SEND_ACCOUNTS.core, name: '/aws/ecs/pn-external-registries' },
    varPrefix: 'externalRegistries',
  },
];
