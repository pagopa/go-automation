/**
 * Known services for the pn-stream-delivery-progress-B2B-ApiGwAlarm runbook.
 */

import { type apigw, SEND_ACCOUNTS, type AccountLogGroup } from '../../../../toolkits/send/index.js';

/** API Gateway AccessLog log group on which the alarm fired. */
export const API_GW_LOG_GROUP: AccountLogGroup = {
  account: SEND_ACCOUNTS.core,
  name: {
    prod: 'pn-stream-microsvc-prod-DeliveryProgressStreamMicroservicePublicAPI-7C4QX60DSSJ-PublicApiLogGroup-7hNXXQfsXQUN',
    uat: 'pn-stream-microsvc-uat-DeliveryProgressStreamMicroservicePublicAPI-14UKP5GPQWMLU-PublicApiLogGroup-VtInQKEMVpiR',
  },
};

export const AUTHORIZER_LOG_GROUP: AccountLogGroup = {
  account: SEND_ACCOUNTS.core,
  name: '/aws/lambda/pn-ApiKeyAuthorizerV2Lambda',
};
export const VERSIONING_LOG_GROUP: AccountLogGroup = {
  account: SEND_ACCOUNTS.core,
  name: '/aws/lambda/pn-versioningV1V2StreamLambda',
};

/**
 * Entry service: the first microservice analysed for any trace that
 * survives API Gateway parsing.
 */
export const ENTRY_SERVICE: apigw.ApiGwService = {
  name: 'pn-stream',
  varPrefix: 'stream',
  logGroup: { account: SEND_ACCOUNTS.core, name: '/aws/ecs/pn-stream' },
  executionLogGroup: {
    account: SEND_ACCOUNTS.core,
    name: { prod: 'API-Gateway-Execution-Logs_896uiabb64/unique', uat: 'API-Gateway-Execution-Logs_camlb9b1x1/unique' },
  },
};
