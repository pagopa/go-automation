import { RunbookKinds, RunbookProducts, type RunbookRegistration } from '../../../../toolkits/interop/index.js';
import { INTEROP_API_1_0_5XX_ALARM } from './alarmDefinition.js';
import { buildRunbook } from './runbook.js';

export const INTEROP_API_1_0_APIGW_5XX_REGISTRATION: RunbookRegistration = {
  key: INTEROP_API_1_0_5XX_ALARM.runbookKey,
  product: RunbookProducts.INTEROP,
  kind: RunbookKinds.APIGW,
  categories: ['INTEROP'],
  alarmNames: INTEROP_API_1_0_5XX_ALARM.alarmNames,
  build: buildRunbook,
};
