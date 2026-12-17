import { RunbookKinds, RunbookProducts, type RunbookRegistration } from '../../../../toolkits/send/index.js';

import { buildRunbook } from './runbook.js';

const KEY = 'pn-Warning-Notification-Dispatcher-lambda-LogInvocationErrors-Alarm';

export const WARNING_NOTIFICATION_DISPATCHER_LAMBDA_LOG_INVOCATION_ERRORS_ALARM_REGISTRATION: RunbookRegistration = {
  key: KEY,
  product: RunbookProducts.SEND,
  kind: RunbookKinds.LAMBDA,
  categories: ['MONITORING'],
  alarmNames: [
    'pn-Warning-Notification-Dispatcher-lambda-prod-LogInvocationErrors-Alarm',
    'pn-Warning-Notification-Dispatcher-lambda-uat-LogInvocationErrors-Alarm',
  ],
  build: buildRunbook,
};
