/**
 * Runbook: pn-Warning-Notification-Dispatcher-lambda-LogInvocationErrors-Alarm
 */

import { lambda } from '../../../../toolkits/send/index.js';
import type { Runbook } from '../../../../engine/index.js';

import { LAMBDA_FUNCTION } from './knownServices.js';
import { KNOWN_ERRORS } from './knownErrors.js';

/**
 * Builds the pn-Warning-Notification-Dispatcher-lambda-LogInvocationErrors-Alarm runbook definition.
 *
 * @returns A validated {@link Runbook} ready for execution
 */
export function buildRunbook(): Runbook {
  return lambda.createSendLambdaAlarmRunbook({
    id: 'pn-Warning-Notification-Dispatcher-lambda-LogInvocationErrors-Alarm',
    metadata: {
      name: 'pn-Warning-Notification-Dispatcher-lambda-LogInvocationErrors-Alarm',
      description: 'Analizza gli errori della Lambda che inoltra avvisi e report sui canali Slack',
      version: '1.0.0',
      type: 'alarm-resolution',
      team: 'GO',
      tags: ['lambda', 'pn-Warning-Notification-Dispatcher-lambda', 'slack', 'monitoring'],
    },
    lambda: LAMBDA_FUNCTION,
    knownErrors: KNOWN_ERRORS,
    analysisDefaults: {
      runbookName: 'pn-Warning-Notification-Dispatcher-lambda-LogInvocationErrors-Alarm',
      links: [
        {
          url: 'https://pagopa.atlassian.net/wiki/spaces/GO/pages/3500212807/pn-Warning-Notification-Dispatcher-lambda-prod-LogInvocationErrors-Alarm',
          name: 'pn-Warning-Notification-Dispatcher-lambda-prod-LogInvocationErrors-Alarm',
          type: 'CONFLUENCE',
        },
      ],
    },
  });
}
