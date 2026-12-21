/**
 * Known services for the pn-legalConservationStarter-CSost-downstream-detection-Alarm runbook.
 */

import { type lambda, SEND_ACCOUNTS } from '../../../../toolkits/send/index.js';

/** Entry Lambda whose log group is the primary source. */
export const LAMBDA_FUNCTION: lambda.LambdaFunction = {
  name: 'pn-legalConservationStarter',
  logGroup: { account: SEND_ACCOUNTS.confinfo, name: '/aws/lambda/pn-legalConservationStarter' },
  varPrefix: 'legalConservationStarter',
};

/** The Lambda calls Konecta (CSost) over HTTP: no SEND microservice to follow. */
export const DOWNSTREAMS: ReadonlyArray<lambda.LambdaDownstream> = [];
