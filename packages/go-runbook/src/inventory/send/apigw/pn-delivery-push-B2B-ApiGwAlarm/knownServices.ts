/**
 * Constants for the pn-delivery-push-B2B-ApiGwAlarm runbook.
 */

import { type apigw, SEND_ACCOUNTS, type AccountLogGroup } from '../../../../toolkits/send/index.js';

/** API Gateway AccessLog log group for pn-delivery-push B2B public API */
export const API_GW_LOG_GROUP: AccountLogGroup = {
  account: SEND_ACCOUNTS.core,
  name: {
    prod: 'pn-delivery-push-microsvc-prod-DeliveryPushMicroservicePublicAPI-1RDV2OUR6YHIN-PublicApiLogGroup-DJFkmNW2FvW0',
    uat: 'pn-delivery-push-microsvc-uat-DeliveryPushMicroservicePublicAPI-19VZUUUSDVCDV-PublicApiLogGroup-ZmaJfFhxv7Sk',
  },
};

/**
 * Entry service: the trace always lands on pn-delivery-push first.
 */
export const ENTRY_SERVICE: apigw.ApiGwService = {
  name: 'pn-delivery-push',
  varPrefix: 'deliveryPush',
  logGroup: { account: SEND_ACCOUNTS.core, name: '/aws/ecs/pn-delivery-push' },
};

/**
 * Additional microservices reachable from {@link ENTRY_SERVICE} through
 * known URLs. Order is irrelevant: each service is entered only when a
 * matching {@link apigw.KnownUrl} is observed in the upstream logs.
 */
export const REACHABLE_SERVICES: ReadonlyArray<apigw.ApiGwService> = [
  {
    name: 'pn-delivery',
    logGroup: { account: SEND_ACCOUNTS.core, name: '/aws/ecs/pn-delivery' },
    varPrefix: 'delivery',
  },
  {
    name: 'pn-safestorage',
    logGroup: { account: SEND_ACCOUNTS.confinfo, name: '/aws/ecs/pn-safe-storage' },
    varPrefix: 'safestorage',
  },
  {
    name: 'pn-data-vault',
    logGroup: { account: SEND_ACCOUNTS.confinfo, name: '/aws/ecs/pn-data-vault-sep' },
    varPrefix: 'dataVault',
  },
];
