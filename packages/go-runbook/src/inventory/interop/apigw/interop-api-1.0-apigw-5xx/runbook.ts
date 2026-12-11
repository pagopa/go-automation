import type { Runbook } from '../../../../engine/index.js';
import { interop } from '../../../../toolkits/interop/index.js';
import { INTEROP_API_1_0_5XX_ALARM as alarm } from './alarmDefinition.js';
import { KNOWN_ERRORS } from './knownErrors.js';

const RUNBOOK_URL = 'https://pagopa.atlassian.net/wiki/pages/viewpage.action?pageId=2140078126';

/**
 * Builds the interop-api-1.0-apigw-5xx runbook definition.
 *
 * @returns A validated {@link Runbook} ready for execution
 */
export function buildRunbook(): Runbook {
  return interop.apigw.createInteropApiGwAlarmRunbook({
    alarm,
    metadata: {
      name: alarm.runbookKey,
      description:
        'Analizza gli allarmi 5xx API Gateway M2M 1.0 INTEROP, i log di interop-be-api-gateway e i CID correlati.',
      version: '1.0.0',
      type: 'alarm-resolution',
      team: 'GO',
      tags: ['interop', 'api-gateway', '5xx', 'm2m', 'api-1.0'],
    },
    occurrenceTimeWindow: { beforeMinutes: 5, afterMinutes: 1 },
    resolverId: 'interop-api-1.0-api-gateway-context',
    queryProfile: {
      ...interop.apigw.INTEROP_API_GW_5XX_SERVICE_ERRORS_PROFILE,
      applicationLogsQueryProfileId: 'interop-k8s-m2m-1.0-5xx',
      // The 009-9991 errors behind an HTTP 500, such as the 401 of the token verification, are logged as WARN.
      buildApplicationLogsQuery: (podApp) =>
        interop.apigw.buildInteropApiGwServiceErrorsQuery(podApp, ['errors: 009-9991']),
    },
    knownErrors: KNOWN_ERRORS,
    analysisDefaults: {
      links: [{ url: RUNBOOK_URL, name: 'Runbook API 1.0 5xx', type: 'CONFLUENCE' }],
    },
  });
}
