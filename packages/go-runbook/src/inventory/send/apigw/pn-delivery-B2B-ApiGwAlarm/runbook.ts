/**
 * Runbook: pn-delivery-B2B-ApiGwAlarm
 */

import { ALARM_TIME_RANGE, apigw } from '../../../../toolkits/send/index.js';
import type { Runbook } from '../../../../engine/index.js';

import { API_GW_LOG_GROUP, ENTRY_SERVICE, REACHABLE_SERVICES, VERSIONING_LAMBDA_LOG_GROUP } from './knownServices.js';
import { KNOWN_URLS } from './knownUrls.js';
import { KNOWN_ERRORS } from './knownErrors.js';
import { QueryVersioningLambdaErrorsStep } from './QueryVersioningLambdaErrorsStep.js';
import { VERSIONING_LAMBDA_PROBE_STEP_ID } from './versioningLambdaProbe.js';

/**
 * Builds the pn-delivery-B2B-ApiGwAlarm runbook definition.
 *
 * @returns A validated {@link Runbook} ready for execution
 */
export function buildRunbook(): Runbook {
  return apigw.createSendApiGwAlarmRunbook({
    id: 'pn-delivery-B2B-ApiGwAlarm',
    metadata: {
      name: 'pn-delivery-B2B-ApiGwAlarm',
      description: 'Analizza gli errori 5xx della API pubblica B2B di pn-delivery e i servizi correlati.',
      version: '4.3.0',
      type: 'alarm-resolution',
      team: 'GO',
      tags: [
        'api-gateway',
        'pn-delivery',
        'pn-external-registries',
        'pn-delivery-push',
        'pn-data-vault',
        'pn-f24',
        'pn-safestorage',
        'pn-ApiKeyAuthorizerV2Lambda',
      ],
    },
    apiGwLogGroup: API_GW_LOG_GROUP,
    entryService: ENTRY_SERVICE,
    services: REACHABLE_SERVICES,
    knownUrls: KNOWN_URLS,
    authorizerFailureCheck: {
      defaultAuthorizer: apigw.API_GW_AUTHORIZER_LAMBDAS['pn-ApiKeyAuthorizerV2Lambda'],
    },
    executionLogAnalysisMode: 'best-effort',
    hooks: [
      {
        at: 'after-entry-read',
        evidence: [
          {
            id: 'versioning-lambda-errors',
            label: 'Errori Lambda versioning',
            type: 'log-sample',
            retention: { mode: 'latest', limit: 5, timestampField: '@timestamp' },
          },
        ],
        step: new QueryVersioningLambdaErrorsStep({
          id: VERSIONING_LAMBDA_PROBE_STEP_ID,
          label: 'Verifica errori Lambda versioning',
          lambdaLogGroup: VERSIONING_LAMBDA_LOG_GROUP,
          timeRangeFromParams: ALARM_TIME_RANGE,
        }),
        silent: true,
      },
    ],
    knownErrors: KNOWN_ERRORS,
  });
}
