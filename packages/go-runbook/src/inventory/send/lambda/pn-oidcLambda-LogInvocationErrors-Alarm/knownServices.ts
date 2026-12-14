/**
 * Known services for the pn-oidcLambda-LogInvocationErrors-Alarm runbook.
 */

import { type lambda, SEND_ACCOUNTS } from '../../../../toolkits/send/index.js';

/** Entry Lambda whose log group is the primary source. */
export const LAMBDA_FUNCTION: lambda.LambdaFunction = {
  name: 'pn-oidcLambda',
  logGroup: { account: SEND_ACCOUNTS.core, name: '/aws/lambda/pn-oidcLambda' },
  varPrefix: 'oidcLambda',
};

/** Downstream microservices reachable from the Lambda. */
export const DOWNSTREAMS: ReadonlyArray<lambda.LambdaDownstream> = [];
