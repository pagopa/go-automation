/**
 * Runbook: pn-address-manager-POSTEL-downstream-detection-Alarm
 */

import { downstream, unknownErrorFallback } from '../../../../toolkits/send/index.js';
import type { Runbook } from '../../../../engine/index.js';

import { KNOWN_ERRORS } from './knownErrors.js';
import { ADDRESS_MANAGER_LOG_GROUP, DOWNSTREAM, SERVICE } from './knownServices.js';
import { VerifyPostelBatchesStep } from './VerifyPostelBatchesStep.js';

/** Builds the pn-address-manager POSTEL downstream-detection runbook. */
export function buildRunbook(): Runbook {
  return downstream.createDownstreamAlarmRunbook({
    id: 'pn-address-manager-POSTEL-downstream-detection-Alarm',
    metadata: {
      name: 'pn-address-manager-POSTEL-downstream-detection-Alarm',
      description:
        'Gestire gli allarmi generati dagli errori POSTEL e verificare il recupero di tutti i batch di normalizzazione impattati.',
      version: '1.0.0',
      type: 'alarm-resolution',
      team: 'GO',
      tags: ['service', 'pn-address-manager', 'downstream', 'POSTEL', 'batch-retry'],
    },
    service: SERVICE,
    downstream: DOWNSTREAM,
    knownErrors: KNOWN_ERRORS,
    occurrenceTimeWindow: {
      beforeMinutes: 10,
      afterMinutes: 5,
    },
    hooks: [
      {
        at: 'after-service-scan',
        step: new VerifyPostelBatchesStep({
          id: 'verify-postel-batches',
          label: 'Verifica recupero batch POSTEL',
          fromStep: 'query-pn-address-manager',
          logGroup: ADDRESS_MANAGER_LOG_GROUP,
        }),
        continueOnFailure: true,
        silent: true,
      },
    ],
    fallbackAction: unknownErrorFallback('Recupero dei batch POSTEL non ancora dimostrato.', [
      ['Dettaglio', 'proseguire la verifica dei batch mancanti e del downstream Consolidatore postale.'],
      ['Servizio', 'pn-address-manager'],
      ['Batch impattati', '{{vars.postelImpactedBatchCount}}'],
      ['Batch WORKED', '{{vars.postelWorkedBatchCount}}'],
      ['Batch non verificati', '{{vars.postelPendingBatchCount}}'],
      ['Batch ID non verificati', '{{vars.postelPendingBatchIds}}'],
      ['Finestra di recupero', '{{vars.postelRecoveryAfterMinutes}} minuti'],
      ['Errore', '{{vars.addressManagerErrorMsg}}'],
    ]),
  });
}
