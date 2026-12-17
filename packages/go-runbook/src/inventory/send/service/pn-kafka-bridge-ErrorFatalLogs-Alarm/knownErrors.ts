import { type KnownError, stepEvidenceMatches } from '../../../../engine/index.js';
import { knownError } from '../../../../toolkits/send/index.js';

const STEP_ID = 'query-pn-kafka-bridge';
const OFFSET_COMMIT_FAILED = 'Offset commit failed on partition \\S+ at offset \\d+: ';
const DETAILS = [
  ['Servizio', 'pn-kafka-bridge'],
  ['Errore', '{{vars.kafkaBridgeErrorMsg}}'],
] as const;
const KAFKA_SDK_THREAD = {
  url: 'https://pagopaspa.slack.com/archives/C065FA9U9H8/p1756132609062029',
  name: 'Thread Slack 25/08/2025',
  type: 'SLACK',
} as const;

/** Messages of the Kafka SDK, which can be ignored, and payment messages that pn-kafka-bridge cannot process. */
export const KNOWN_ERRORS: ReadonlyArray<KnownError> = [
  knownError({
    code: 'SEND_SERVICE_PKBEFLA_OFF-COM-UNE-SER-ERR',
    description: 'Commit dell’offset Kafka non riuscito per un errore inatteso del server',
    condition: stepEvidenceMatches(
      STEP_ID,
      `${OFFSET_COMMIT_FAILED}The server experienced an unexpected error when processing the request`,
    ),
    title: 'SDK Kafka - Offset commit failed: unexpected server error',
    resolution: 'Problematica già segnalata e nota: errori ignorabili scritti dalla SDK di Kafka.',
    details: DETAILS,
    analysis: {
      proposedStatus: 'COMPLETED',
      analysisType: 'ANALYZABLE',
      errorDetails: 'Offset commit failed: The server experienced an unexpected error when processing the request.',
      finalActions: [],
      links: [KAFKA_SDK_THREAD],
    },
  }),
  knownError({
    code: 'SEND_SERVICE_PKBEFLA_OFF-COM-POL-NOT-SAT',
    description: 'Commit dell’offset Kafka respinto perché i parametri non rispettano la policy configurata',
    condition: stepEvidenceMatches(
      STEP_ID,
      `${OFFSET_COMMIT_FAILED}Request parameters do not satisfy the configured policy`,
    ),
    title: 'SDK Kafka - Offset commit failed: configured policy',
    resolution: 'Problematica già segnalata e nota: errori ignorabili scritti dalla SDK di Kafka.',
    details: DETAILS,
    analysis: {
      proposedStatus: 'COMPLETED',
      analysisType: 'ANALYZABLE',
      errorDetails: 'Offset commit failed: Request parameters do not satisfy the configured policy.',
      finalActions: [],
      links: [KAFKA_SDK_THREAD],
    },
  }),
  knownError({
    code: 'SEND_SERVICE_PKBEFLA_LEA-GRO-REB',
    description: 'Richiesta LeaveGroup di un consumer Kafka respinta durante il ribilanciamento del gruppo',
    condition: stepEvidenceMatches(
      STEP_ID,
      'LeaveGroup request with .*failed with error: The group is rebalancing, so a rejoin is needed',
    ),
    title: 'SDK Kafka - LeaveGroup failed: the group is rebalancing',
    resolution: 'Errore noto e ignorabile.',
    details: DETAILS,
    analysis: {
      proposedStatus: 'COMPLETED',
      analysisType: 'ANALYZABLE',
      errorDetails: 'LeaveGroup request failed with error: The group is rebalancing, so a rejoin is needed.',
      finalActions: [],
      links: [],
    },
  }),
  knownError({
    code: 'SEND_SERVICE_PKBEFLA_PAY-REC-DES',
    description: 'Evento di pagamento non deserializzabile per un bug nel parsing della data',
    condition: stepEvidenceMatches(
      STEP_ID,
      'Error deserializing payment record from topic \\S+ partition \\d+ at offset \\d+ \\(InvalidFormatException\\)',
    ),
    title: 'Error deserializing payment record (InvalidFormatException)',
    resolution: 'Errore noto, tracciato in PN-22719.',
    details: DETAILS,
    analysis: {
      proposedStatus: 'COMPLETED',
      analysisType: 'ANALYZABLE',
      errorDetails: 'Error deserializing payment record (InvalidFormatException).',
      finalActions: [],
      links: [{ url: 'https://pagopa.atlassian.net/browse/PN-22719', name: 'PN-22719', type: 'JIRA' }],
    },
  }),
  knownError({
    code: 'SEND_SERVICE_PKBEFLA_PAY-PAY-NOT-VAL',
    description: 'Evento di pagamento ricevuto senza un campo obbligatorio',
    condition: stepEvidenceMatches(STEP_ID, 'Payload received is not valid: .*PagoPaPaymentMessage'),
    title: 'Payload received is not valid (PagoPaPaymentMessage)',
    resolution: 'Risoluzione non documentata.',
    details: DETAILS,
    analysis: {
      proposedStatus: 'IN_PROGRESS',
      analysisType: 'ANALYZABLE',
      errorDetails: 'Payload received is not valid: campo obbligatorio assente in PagoPaPaymentMessage.',
      finalActions: [],
      links: [],
    },
  }),
];
