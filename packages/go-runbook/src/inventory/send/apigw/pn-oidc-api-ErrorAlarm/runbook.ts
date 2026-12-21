/**
 * Runbook: pn-oidc-api-ErrorAlarm
 */

import { apigw } from '../../../../toolkits/send/index.js';
import type { Runbook } from '../../../../engine/index.js';

import { API_GW_LOG_GROUP, OIDC_LAMBDA } from './knownServices.js';
import { KNOWN_ERRORS } from './knownErrors.js';

/**
 * Builds the pn-oidc-api-ErrorAlarm runbook definition.
 *
 * @returns A validated {@link Runbook} ready for execution
 */
export function buildRunbook(): Runbook {
  return apigw.createSendApiGwAlarmRunbook({
    id: 'pn-oidc-api-ErrorAlarm',
    metadata: {
      name: 'pn-oidc-api-ErrorAlarm',
      description:
        'Analizza gli errori 500 e i picchi di errori 400 dell’API Gateway pn-oidc-api e della Lambda pn-oidcLambda.',
      version: '1.0.0',
      type: 'alarm-resolution',
      team: 'GO',
      tags: ['api-gateway', 'pn-oidc-api', 'pn-oidcLambda', 'oidc'],
    },
    apiGwLogGroup: API_GW_LOG_GROUP,
    // The alarm counts the 5xx and a tenth of the 4xx: the 4xx are read only without any 5xx.
    fallbackMinStatusCode: 400,
    paginateAccessLogResults: true,
    integrationLambda: OIDC_LAMBDA,
    knownUrls: [],
    knownErrors: KNOWN_ERRORS,
    analysisDefaults: {
      finalActions: [],
      links: [
        {
          url: 'https://pagopa.atlassian.net/wiki/spaces/GO/pages/3485434118/pn-oidc-api-ErrorAlarm',
          name: 'Runbook pn-oidc-api-ErrorAlarm',
          type: 'CONFLUENCE',
        },
      ],
    },
  });
}
