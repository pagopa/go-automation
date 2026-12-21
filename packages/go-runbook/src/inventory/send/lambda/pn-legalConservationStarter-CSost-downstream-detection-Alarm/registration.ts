import { RunbookKinds, RunbookProducts, type RunbookRegistration } from '../../../../toolkits/send/index.js';

import { buildRunbook } from './runbook.js';

const KEY = 'pn-legalConservationStarter-CSost-downstream-detection-Alarm';

export const LEGAL_CONSERVATION_STARTER_C_SOST_DOWNSTREAM_DETECTION_ALARM_REGISTRATION: RunbookRegistration = {
  key: KEY,
  product: RunbookProducts.SEND,
  kind: RunbookKinds.LAMBDA,
  categories: ['INTEGRATION'],
  alarmNames: [KEY],
  build: buildRunbook,
};
