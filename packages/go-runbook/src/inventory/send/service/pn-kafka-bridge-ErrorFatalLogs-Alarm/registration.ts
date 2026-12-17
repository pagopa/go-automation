import { RunbookKinds, RunbookProducts, type RunbookRegistration } from '../../../../toolkits/send/index.js';

import { KAFKA_BRIDGE_ERROR_FATAL_LOGS_ALARM } from './alarmDefinition.js';
import { buildRunbook } from './runbook.js';

export const KAFKA_BRIDGE_ERROR_FATAL_LOGS_REGISTRATION: RunbookRegistration = {
  key: KAFKA_BRIDGE_ERROR_FATAL_LOGS_ALARM,
  product: RunbookProducts.SEND,
  kind: RunbookKinds.SERVICE,
  categories: ['INTEGRATION'],
  alarmNames: [KAFKA_BRIDGE_ERROR_FATAL_LOGS_ALARM],
  build: buildRunbook,
};
