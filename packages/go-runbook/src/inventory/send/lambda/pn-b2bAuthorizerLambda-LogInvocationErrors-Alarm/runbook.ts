/**
 * Runbook: pn-b2bAuthorizerLambda-LogInvocationErrors-Alarm
 */

import { lambda } from '../../../../toolkits/send/index.js';
import type { Runbook } from '../../../../engine/index.js';

import { LAMBDA_FUNCTION, DOWNSTREAMS } from './knownServices.js';
import { KNOWN_ERRORS } from './knownErrors.js';

/**
 * Builds the pn-b2bAuthorizerLambda-LogInvocationErrors-Alarm runbook definition.
 *
 * @returns A validated {@link Runbook} ready for execution
 */
export function buildRunbook(): Runbook {
  return lambda.createSendLambdaAlarmRunbook({
    id: 'pn-b2bAuthorizerLambda-LogInvocationErrors-Alarm',
    metadata: {
      name: 'pn-b2bAuthorizerLambda-LogInvocationErrors-Alarm',
      description: 'Analizza gli allarmi LogInvocationErrors della lambda pn-b2bAuthorizerLambda',
      version: '1.0.0',
      type: 'alarm-resolution',
      team: 'GO',
      tags: ['lambda', 'pn-b2bAuthorizerLambda'],
    },
    lambda: LAMBDA_FUNCTION,
    downstreams: DOWNSTREAMS,
    knownErrors: KNOWN_ERRORS,
  });
}
