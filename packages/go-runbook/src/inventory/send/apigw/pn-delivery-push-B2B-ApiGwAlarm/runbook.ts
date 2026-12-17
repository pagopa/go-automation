/**
 * Runbook: pn-delivery-push-B2B-ApiGwAlarm
 */

import { apigw } from '../../../../toolkits/send/index.js';
import type { Runbook } from '../../../../engine/index.js';

import { API_GW_LOG_GROUP, ENTRY_SERVICE, REACHABLE_SERVICES } from './knownServices.js';
import { KNOWN_URLS } from './knownUrls.js';
import { KNOWN_ERRORS } from './knownErrors.js';

/**
 * Builds the pn-delivery-push-B2B-ApiGwAlarm runbook definition.
 *
 * @returns A validated {@link Runbook} ready for execution
 */
export function buildRunbook(): Runbook {
  return apigw.createSendApiGwAlarmRunbook({
    id: 'pn-delivery-push-B2B-ApiGwAlarm',
    metadata: {
      name: 'pn-delivery-push-B2B-ApiGwAlarm',
      description: 'Analizza gli allarmi API Gateway del microservizio pn-delivery-push per le API B2B.',
      version: '3.1.0',
      type: 'alarm-resolution',
      team: 'GO',
      tags: [
        'api-gateway',
        'pn-delivery-push',
        'pn-delivery',
        'pn-safestorage',
        'pn-data-vault',
        'pn-ApiKeyAuthorizerV2Lambda',
      ],
    },
    apiGwLogGroup: API_GW_LOG_GROUP,
    minStatusCode: 400,
    entryService: ENTRY_SERVICE,
    services: REACHABLE_SERVICES,
    knownUrls: KNOWN_URLS,
    authorizerFailureCheck: {
      defaultAuthorizer: apigw.API_GW_AUTHORIZER_LAMBDAS['pn-ApiKeyAuthorizerV2Lambda'],
    },
    knownErrors: KNOWN_ERRORS,
  });
}
