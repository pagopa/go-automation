/**
 * Constants for the pn-delivery-IO_EXP-ApiGwAlarm runbook.
 */

import { type apigw, SEND_ACCOUNTS, type AccountLogGroup } from '../../../../toolkits/send/index.js';

import { DELIVERY_API_GW_EXECUTION_LOG_GROUP } from '../../shared/DELIVERY_API_GW_EXECUTION_LOG_GROUP.js';

// Retain warning stack traces and outgoing calls without collecting DEBUG payloads.
const SERVICE_QUERY = `{{FILTER_CLAUSE}}
| filter level = 'ERROR' or level = 'WARN' or @message like 'Invoking external service'
| sort @timestamp asc
| limit 10000
| display @timestamp, level, @message, trace_id`;

/** API Gateway AccessLog log group for pn-delivery-IO_EXP public API */
export const API_GW_LOG_GROUP: AccountLogGroup = {
  account: SEND_ACCOUNTS.core,
  name: {
    prod: 'pn-delivery-microsvc-prod-DeliveryMicroservicePublicIoAPI-VKXCJ0RGO2A9-PublicApiLogGroup-7pB9Jdze4wiI',
    uat: 'pn-delivery-microsvc-uat-DeliveryMicroservicePublicIoAPI-1TAZTSG9V3PDS-PublicApiLogGroup-9OMF1xSY6i0z',
  },
};

/**
 * Entry service for requests that reached the application integration.
 */
export const ENTRY_SERVICE: apigw.ApiGwService = {
  name: 'pn-delivery',
  varPrefix: 'delivery',
  logGroup: { account: SEND_ACCOUNTS.core, name: '/aws/ecs/pn-delivery' },
  executionLogGroup: DELIVERY_API_GW_EXECUTION_LOG_GROUP,
  queryOverride: SERVICE_QUERY,
};

/**
 * Additional microservices reachable from {@link ENTRY_SERVICE} through
 * known URLs. Order is irrelevant: each service is entered only when a
 * matching {@link apigw.KnownUrl} is observed in the upstream logs.
 */
export const REACHABLE_SERVICES: ReadonlyArray<apigw.ApiGwService> = [
  {
    name: 'pn-f24',
    logGroup: { account: SEND_ACCOUNTS.core, name: '/aws/ecs/pn-f24' },
    varPrefix: 'f24',
    queryOverride: SERVICE_QUERY,
  },
  {
    name: 'pn-safestorage',
    logGroup: { account: SEND_ACCOUNTS.confinfo, name: '/aws/ecs/pn-safe-storage' },
    varPrefix: 'safeStorage',
    queryOverride: SERVICE_QUERY,
  },
  {
    name: 'pn-data-vault',
    logGroup: { account: SEND_ACCOUNTS.confinfo, name: '/aws/ecs/pn-data-vault-sep' },
    varPrefix: 'dataVault',
    queryOverride: SERVICE_QUERY,
  },
];
