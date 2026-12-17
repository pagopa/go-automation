import { service, unknownErrorFallback } from '../../../../toolkits/send/index.js';
import type { Runbook } from '../../../../engine/index.js';

import { KAFKA_BRIDGE_ERROR_FATAL_LOGS_ALARM } from './alarmDefinition.js';
import { KNOWN_ERRORS } from './knownErrors.js';
import { SERVICE } from './knownServices.js';

const RUNBOOK_URL = 'https://pagopa.atlassian.net/wiki/spaces/GO/pages/2123595784/pn-kafka-bridge-ErrorFatalLogs-Alarm';

/**
 * Builds the pn-kafka-bridge-ErrorFatalLogs-Alarm runbook definition.
 *
 * @returns A validated {@link Runbook} ready for execution
 */
export function buildRunbook(): Runbook {
  return service.createSendServiceAlarmRunbook({
    id: KAFKA_BRIDGE_ERROR_FATAL_LOGS_ALARM,
    metadata: {
      name: KAFKA_BRIDGE_ERROR_FATAL_LOGS_ALARM,
      description: 'Analizza gli errori di pn-kafka-bridge e riconosce i messaggi ignorabili della SDK di Kafka.',
      version: '1.0.0',
      type: 'alarm-resolution',
      team: 'GO',
      tags: ['service', 'pn-kafka-bridge', 'kafka'],
    },
    service: SERVICE,
    knownErrors: KNOWN_ERRORS,
    occurrenceTimeWindow: { beforeMinutes: 5, afterMinutes: 5 },
    analysisDefaults: {
      runbookName: KAFKA_BRIDGE_ERROR_FATAL_LOGS_ALARM,
      links: [{ url: RUNBOOK_URL, name: KAFKA_BRIDGE_ERROR_FATAL_LOGS_ALARM, type: 'CONFLUENCE' }],
    },
    fallbackAction: unknownErrorFallback('Errore pn-kafka-bridge non censito nella tabella dei casi noti', [
      ['Servizio', 'pn-kafka-bridge'],
      ['Errore', '{{vars.kafkaBridgeErrorMsg}}'],
      ['Trace ID', '{{vars.kafkaBridgeTraceId}}'],
      ['Azione', 'Nuova casistica da analizzare e documentare nella tabella Casi noti.'],
    ]),
  });
}
