/**
 * Runbook: pn-oidcLambda-LogInvocationErrors-Alarm
 */

import { lambda } from '../../../../toolkits/send/index.js';
import type { Runbook } from '../../../../engine/index.js';

import { LAMBDA_FUNCTION, DOWNSTREAMS } from './knownServices.js';
import { DOWNSTREAM_ERROR_PATTERNS } from './downstreamErrorPatterns.js';
import { KNOWN_ERRORS } from './knownErrors.js';

/**
 * Builds the pn-oidcLambda-LogInvocationErrors-Alarm runbook definition.
 *
 * @returns A validated {@link Runbook} ready for execution
 */
export function buildRunbook(): Runbook {
  return lambda.createSendLambdaAlarmRunbook({
    id: 'pn-oidcLambda-LogInvocationErrors-Alarm',
    metadata: {
      name: 'pn-oidcLambda-LogInvocationErrors-Alarm',
      description: 'Gestire in modo standardizzato gli allarmi generati dalla lambda pn-oidcLambda',
      version: '1.0.0',
      type: 'alarm-resolution',
      team: 'GO',
      tags: ['lambda', 'pn-oidcLambda', 'oidc'],
    },
    lambda: LAMBDA_FUNCTION,
    downstreams: DOWNSTREAMS,
    downstreamErrorPatterns: DOWNSTREAM_ERROR_PATTERNS,
    knownErrors: KNOWN_ERRORS,
  });
}
