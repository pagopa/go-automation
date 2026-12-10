/**
 * Known services for the pn-ioAuthorizerLambda-LogInvocationErrors-Alarm runbook.
 */

import { type lambda, SEND_ACCOUNTS } from '../../../../toolkits/send/index.js';

/** Entry Lambda whose log group is the primary source. */
export const LAMBDA_FUNCTION: lambda.LambdaFunction = {
  name: 'pn-ioAuthorizerLambda',
  logGroup: { account: SEND_ACCOUNTS.core, name: '/aws/lambda/pn-ioAuthorizerLambda' },
  varPrefix: 'ioAuthorizer',
  eventSource: 'api-gateway-authorizer',
};

/**
 * Downstream microservices reachable from the Lambda. Each entry is queried
 * by the Lambda requestId only when a {@link lambda.DownstreamErrorPattern}
 * routes to it and a `logGroup` is provided.
 *
 * TODO: add reachable downstream services as the analysis surfaces them.
 */
export const DOWNSTREAMS: ReadonlyArray<lambda.LambdaDownstream> = [
  // {
  //   name: 'pn-some-service',
  //   varPrefix: 'someService',
  //   logGroup: '/aws/ecs/pn-some-service',
  // },
];
