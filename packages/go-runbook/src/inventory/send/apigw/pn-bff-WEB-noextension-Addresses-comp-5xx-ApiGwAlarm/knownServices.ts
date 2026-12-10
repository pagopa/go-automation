/**
 * Known services for the pn-bff-WEB-noextension-Addresses-comp-5xx-ApiGwAlarm runbook.
 */

import { type apigw, SEND_ACCOUNTS, type AccountLogGroup } from '../../../../toolkits/send/index.js';

/** API Gateway AccessLog log group on which the alarm fired. */
export const API_GW_LOG_GROUP: AccountLogGroup = {
  account: SEND_ACCOUNTS.core,
  name: {
    prod: 'pn-bff-microsvc-prod-BffMicroservicePublicWebAPI-8Y6ZXNO6NRW5-PublicApiLogGroup-WgESVfe1onxD',
    uat: 'pn-bff-microsvc-uat-BffMicroservicePublicWebAPI-1N9XOYC9J00B8-PublicApiLogGroup-VDqU8OOEj7e6',
  },
};

/**
 * Entry service: the first microservice analysed for any trace that
 * survives API Gateway parsing.
 */
export const ENTRY_SERVICE: apigw.ApiGwService = {
  name: 'pn-bff',
  varPrefix: 'bff',
  logGroup: { account: SEND_ACCOUNTS.core, name: '/aws/ecs/pn-bff' },
  executionLogGroup: {
    account: SEND_ACCOUNTS.core,
    name: { prod: 'API-Gateway-Execution-Logs_m93sy9txx7/unique', uat: 'API-Gateway-Execution-Logs_img1w6sk7b/unique' },
  },
};

/** The documented case is identified in BFF logs; no outgoing URL is documented. */
export const REACHABLE_SERVICES: ReadonlyArray<apigw.ApiGwService> = [];
