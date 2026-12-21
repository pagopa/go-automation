/**
 * Runbook: pn-bff-WEB-noextension-UserConsents-comp-5xx-ApiGwAlarm
 */

import { apigw } from '../../../../toolkits/send/index.js';
import type { Runbook } from '../../../../engine/index.js';

import { API_GW_LOG_GROUP, ENTRY_SERVICE, REACHABLE_SERVICES } from './knownServices.js';
import { KNOWN_URLS } from './knownUrls.js';
import { KNOWN_ERRORS } from './knownErrors.js';
import { USER_CONSENTS_QUERY_PROFILE } from './queryProfile.js';

/**
 * Builds the pn-bff-WEB-noextension-UserConsents-comp-5xx-ApiGwAlarm runbook definition.
 *
 * @returns A validated {@link Runbook} ready for execution
 */
export function buildRunbook(): Runbook {
  return apigw.createSendApiGwAlarmRunbook({
    id: 'pn-bff-WEB-noextension-UserConsents-comp-5xx-ApiGwAlarm',
    metadata: {
      name: 'pn-bff-WEB-noextension-UserConsents-comp-5xx-ApiGwAlarm',
      description: 'Analizza gli errori 5xx delle API WEB UserConsents (tos-privacy) del BFF.',
      version: '1.0.0',
      type: 'alarm-resolution',
      team: 'GO',
      tags: ['api-gateway', 'pn-bff', 'user-consents', 'pn-user-attributes', 'pn-external-registries'],
    },
    apiGwLogGroup: API_GW_LOG_GROUP,
    entryService: ENTRY_SERVICE,
    services: REACHABLE_SERVICES,
    knownUrls: KNOWN_URLS,
    queryProfile: USER_CONSENTS_QUERY_PROFILE,
    paginateAccessLogResults: true,
    fallbackMinStatusCode: 400,
    executionLogAnalysisMode: 'best-effort',
    authorizerFailureCheck: {
      defaultAuthorizer: apigw.API_GW_AUTHORIZER_LAMBDAS['pn-jwtAuthorizerLambda'],
    },
    knownErrors: KNOWN_ERRORS,
    analysisDefaults: {
      finalActions: [],
      links: [
        {
          url: 'https://pagopa.atlassian.net/wiki/spaces/GO/pages/2725707841/pn-bff-WEB-noextension-UserConsents-comp-5xx-ApiGwAlarm+v2',
          name: 'Runbook API WEB UserConsents',
          type: 'CONFLUENCE',
        },
      ],
    },
  });
}
