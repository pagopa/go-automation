/**
 * Runbook: pn-mandate-acceptance-failure-f04-Alarm
 */

import { service } from '../../../../toolkits/send/index.js';
import type { Runbook } from '../../../../engine/index.js';

import { MANDATE_ACCEPTANCE_FAILURE_F04_ALARM } from './alarmDefinition.js';
import { KNOWN_ERRORS } from './knownErrors.js';
import { SERVICE } from './knownServices.js';

const RUNBOOK_URL =
  'https://pagopa.atlassian.net/wiki/spaces/GO/pages/3188129793/pn-mandate-acceptance-failure-f04-Alarm';

/** Builds the pn-mandate FR04 CIE acceptance-failure runbook. */
export function buildRunbook(): Runbook {
  return service.createSendServiceAlarmRunbook({
    id: MANDATE_ACCEPTANCE_FAILURE_F04_ALARM,
    metadata: {
      name: MANDATE_ACCEPTANCE_FAILURE_F04_ALARM,
      description:
        'Analizza gli errori di categoria FR04 durante l’accettazione delle deleghe CIE e riconosce il caso documentato della validazione dei dati CIE fallita.',
      version: '1.0.0',
      type: 'alarm-resolution',
      team: 'GO',
      tags: ['service', 'pn-mandate', 'mandate-acceptance', 'CIE', 'FR04'],
    },
    service: SERVICE,
    knownErrors: KNOWN_ERRORS,
    analysisDefaults: {
      runbookName: MANDATE_ACCEPTANCE_FAILURE_F04_ALARM,
      links: [
        {
          url: RUNBOOK_URL,
          name: MANDATE_ACCEPTANCE_FAILURE_F04_ALARM,
          type: 'CONFLUENCE',
        },
      ],
    },
  });
}
