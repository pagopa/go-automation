/**
 * Constants for the pn-delivery-B2B-ApiGwAlarm runbook.
 */

import { type apigw, SEND_ACCOUNTS, type AccountLogGroup } from '../../../../toolkits/send/index.js';

import { EXTERNAL_REGISTRIES_EXCLUSIONS } from './externalRegistriesDiagnoses.js';

const EXTERNAL_REGISTRIES_QUERY = `{{FILTER_CLAUSE}}
| filter level == 'ERROR' or @message like 'Invoking external service Selfcare'
| limit 10000
| display @timestamp, level, ms, @message, trace_id`;

const DATA_VAULT_QUERY = `{{FILTER_CLAUSE}}
| filter level == 'ERROR'
    or @message like 'Successful API operation: RecipientsApi._getRecipientDenominationByInternalId'
    or @message like 'Ending process _getRecipientDenominationByInternalId'
| limit 10000
| display @timestamp, level, ms, @message, trace_id`;

/** API Gateway AccessLog log group for the pn-delivery B2B public API */
export const API_GW_LOG_GROUP: AccountLogGroup = {
  account: SEND_ACCOUNTS.core,
  name: {
    prod: 'pn-delivery-microsvc-prod-DeliveryMicroservicePublicAPI-1LXSVUHQG11JS-PublicApiLogGroup-Q9vhNTsSTzh7',
    uat: 'pn-delivery-microsvc-uat-DeliveryMicroservicePublicAPI-16C2ZGU1K1LNQ-PublicApiLogGroup-zeTTCW0Do2dI',
  },
};

/** API Gateway execution log group of the pn-delivery B2B public API. */
export const B2B_API_GW_EXECUTION_LOG_GROUP: AccountLogGroup = {
  account: SEND_ACCOUNTS.core,
  name: { prod: 'API-Gateway-Execution-Logs_0moee7vwh8/unique', uat: 'API-Gateway-Execution-Logs_ybm6x73l0l/unique' },
};

/** Lambda checked by the documented "500 without application logs" case. */
export const VERSIONING_LAMBDA_LOG_GROUP: AccountLogGroup = {
  account: SEND_ACCOUNTS.core,
  name: '/aws/lambda/pn-delivery-versioning-v1v21-getnotificationrequeststatus-lambda',
};

/**
 * Entry service: the trace always lands on pn-delivery first.
 */
export const ENTRY_SERVICE: apigw.ApiGwService = {
  name: 'pn-delivery',
  varPrefix: 'delivery',
  logGroup: { account: SEND_ACCOUNTS.core, name: '/aws/ecs/pn-delivery' },
  executionLogGroup: B2B_API_GW_EXECUTION_LOG_GROUP,
  // One request logs the same error more than once: one node, which descends once.
  mergeIdenticalErrors: true,
};

/**
 * Additional microservices reachable from {@link ENTRY_SERVICE} through
 * known URLs. Order is irrelevant: each service is entered only when a
 * matching {@link apigw.KnownUrl} is observed in the upstream logs.
 */
export const REACHABLE_SERVICES: ReadonlyArray<apigw.ApiGwService> = [
  {
    name: 'pn-external-registries',
    logGroup: { account: SEND_ACCOUNTS.core, name: '/aws/ecs/pn-external-registries' },
    varPrefix: 'externalRegistries',
    queryOverride: EXTERNAL_REGISTRIES_QUERY,
    exclusions: EXTERNAL_REGISTRIES_EXCLUSIONS,
  },
  {
    name: 'pn-delivery-push',
    logGroup: { account: SEND_ACCOUNTS.core, name: '/aws/ecs/pn-delivery-push' },
    varPrefix: 'deliveryPush',
  },
  {
    name: 'pn-data-vault',
    logGroup: { account: SEND_ACCOUNTS.confinfo, name: '/aws/ecs/pn-data-vault-sep' },
    varPrefix: 'dataVault',
    queryOverride: DATA_VAULT_QUERY,
  },
  {
    name: 'pn-f24',
    logGroup: { account: SEND_ACCOUNTS.core, name: '/aws/ecs/pn-f24' },
    varPrefix: 'f24',
  },
  {
    name: 'pn-safestorage',
    logGroup: { account: SEND_ACCOUNTS.confinfo, name: '/aws/ecs/pn-safe-storage' },
    varPrefix: 'safeStorage',
  },
];
