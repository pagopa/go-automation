/**
 * Known services for the pn-Warning-Notification-Dispatcher-lambda-LogInvocationErrors-Alarm runbook.
 */

import { type lambda, SEND_ACCOUNTS } from '../../../../toolkits/send/index.js';

/** Entry Lambda, deployed with the environment in its name. */
export const LAMBDA_FUNCTION: lambda.LambdaFunction = {
  name: 'pn-Warning-Notification-Dispatcher-lambda',
  logGroup: {
    account: SEND_ACCOUNTS.core,
    name: {
      prod: '/aws/lambda/pn-Warning-Notification-Dispatcher-lambda-prod',
      uat: '/aws/lambda/pn-Warning-Notification-Dispatcher-lambda-uat',
    },
  },
  varPrefix: 'warningNotificationDispatcher',
  configuredTimeoutMs: 30_000,
};
