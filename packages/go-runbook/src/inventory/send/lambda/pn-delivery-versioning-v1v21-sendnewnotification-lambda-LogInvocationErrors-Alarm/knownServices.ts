/**
 * Known services for the pn-delivery-versioning-v1v21-sendnewnotification-lambda-LogInvocationErrors-Alarm runbook.
 */

import { type lambda, SEND_ACCOUNTS } from '../../../../toolkits/send/index.js';

/** Entry Lambda whose log group is the primary source. */
export const LAMBDA_FUNCTION: lambda.LambdaFunction = {
  name: 'pn-delivery-versioning-v1v21-sendnewnotification-lambda',
  logGroup: {
    account: SEND_ACCOUNTS.core,
    name: '/aws/lambda/pn-delivery-versioning-v1v21-sendnewnotification-lambda',
  },
  varPrefix: 'deliveryVersioningV1v21SendnewnotificationLambda',
};

/** The alarm counts only failures of the Lambda itself: no downstream to follow. */
export const DOWNSTREAMS: ReadonlyArray<lambda.LambdaDownstream> = [];
