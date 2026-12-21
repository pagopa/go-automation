import { RunbookKinds, RunbookProducts, type RunbookRegistration } from '../../../../toolkits/interop/index.js';
import { K8S_INTEROP_BE_TENANT_PROCESS_ERRORS_ALARM } from './alarmDefinition.js';
import { buildRunbook } from './runbook.js';

export const K8S_INTEROP_BE_TENANT_PROCESS_ERRORS_REGISTRATION: RunbookRegistration = {
  key: K8S_INTEROP_BE_TENANT_PROCESS_ERRORS_ALARM.runbookKey,
  product: RunbookProducts.INTEROP,
  kind: RunbookKinds.K8S,
  categories: ['INTEROP'],
  alarmNames: K8S_INTEROP_BE_TENANT_PROCESS_ERRORS_ALARM.alarmNames,
  build: buildRunbook,
};
