/**
 * Runbook: pn-legalConservationStarter-CSost-downstream-detection-Alarm
 */

import { lambda } from '../../../../toolkits/send/index.js';
import type { Runbook } from '../../../../engine/index.js';

import { LAMBDA_FUNCTION, DOWNSTREAMS } from './knownServices.js';
import { KNOWN_ERRORS } from './knownErrors.js';

/**
 * Builds the pn-legalConservationStarter-CSost-downstream-detection-Alarm runbook definition.
 *
 * @returns A validated {@link Runbook} ready for execution
 */
export function buildRunbook(): Runbook {
  return lambda.createSendLambdaAlarmRunbook({
    id: 'pn-legalConservationStarter-CSost-downstream-detection-Alarm',
    metadata: {
      name: 'pn-legalConservationStarter-CSost-downstream-detection-Alarm',
      description:
        'Analizza gli errori della lambda pn-legalConservationStarter nelle chiamate al servizio di conservazione CSost di Konecta.',
      version: '1.0.0',
      type: 'alarm-resolution',
      team: 'GO',
      tags: ['lambda', 'pn-legalConservationStarter', 'downstream', 'konecta', 'csost'],
    },
    lambda: LAMBDA_FUNCTION,
    downstreams: DOWNSTREAMS,
    knownErrors: KNOWN_ERRORS,
  });
}
