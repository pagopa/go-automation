import { RunbookKinds, RunbookProducts, type RunbookRegistration } from '../../../../toolkits/send/index.js';

import { buildRunbook } from './runbook.js';

const KEY = 'pn-delivery-versioning-v1v21-sendnewnotification-lambda-LogInvocationErrors-Alarm';

export const DELIVERY_VERSIONING_V1V21_SENDNEWNOTIFICATION_LAMBDA_LOG_INVOCATION_ERRORS_ALARM_REGISTRATION: RunbookRegistration =
  {
    key: KEY,
    product: RunbookProducts.SEND,
    kind: RunbookKinds.LAMBDA,
    categories: ['DELIVERY'],
    alarmNames: [KEY],
    build: buildRunbook,
  };
