/**
 * Known services for the pn-oidc-api-ErrorAlarm runbook.
 */

import { type apigw, SEND_ACCOUNTS, type AccountLogGroup } from '../../../../toolkits/send/index.js';

/** API Gateway AccessLog log group on which the alarm fired. */
export const API_GW_LOG_GROUP: AccountLogGroup = {
  account: SEND_ACCOUNTS.core,
  name: {
    prod: 'pn-auth-fleet-microsvc-prod-OidcApiLogGroup-p2X2mLMBHBNW',
    uat: 'pn-auth-fleet-microsvc-uat-OidcApiLogGroup-Rli16gvrL4HU',
  },
};

/** The Lambda that integrates pn-oidc-api. */
export const OIDC_LAMBDA: apigw.ApiGwIntegrationLambda = {
  name: 'pn-oidcLambda',
  logGroup: { account: SEND_ACCOUNTS.core, name: '/aws/lambda/pn-oidcLambda' },
};
