import {
  INTEROP_DOWNSTREAMS,
  INTEROP_KAFKA_SIGNATURES,
  interopErrorLine,
  interopK8sKnownError,
  type InteropK8sKnownErrorRefs,
} from '../../../../toolkits/interop/index.js';
import type { KnownError } from '../../../../engine/index.js';

import { K8S_INTEROP_BE_TENANT_PROCESS_ERRORS_ALARM as alarm } from './alarmDefinition.js';
const REFS: InteropK8sKnownErrorRefs = {
  applicationLogsStepId: alarm.stepIds.queryApplicationLogs,
  cidTrackerStepId: alarm.stepIds.queryCidTracker,
  varPrefix: alarm.varPrefix,
};
export const KNOWN_ERRORS: ReadonlyArray<KnownError> = [
  interopK8sKnownError(REFS, {
    code: 'INTEROP_K8S_K8IBTPE_DUP-EVE-STR-VER',
    description: 'Evento duplicato per richieste in rapida successione',
    regex:
      'Error creating event: error: duplicate key value violates unique constraint[^\\n]*\\bevents_stream_id_version_key\\b',
    evidence: 'APPLICATION_LOGS',
    resolution: 'Risoluzione non documentata. Riferimento: PIN-8886.',
    proposedStatus: 'IN_PROGRESS',
    analysisType: 'ANALYZABLE',
    errorDetails:
      'Solitamente dovuto a richieste duplicate in rapida successione: non va trattato come una Hotfix. Può attivarsi insieme all’allarme k8s-interop-be-ipa-certified-attributes-importer-errors-prod.',
    downstreams: [INTEROP_DOWNSTREAMS.NESSUNO],
    finalActions: [],
    links: [{ url: 'https://pagopa.atlassian.net/browse/PIN-8886', name: 'PIN-8886', type: 'JIRA' }],
  }),
  interopK8sKnownError(REFS, {
    code: 'INTEROP_K8S_K8IBTPE_PUB-KEY-TOK-VER',
    description: 'Errore nel recupero della chiave pubblica e verifica del token fallita',
    regex: 'ERROR \\[tenant-process\\] - (?:\\[[^\\]\\n]*\\] )*Error getting public key\\b',
    evidence: 'APPLICATION_LOGS',
    resolution: 'Risoluzione non documentata. Riferimento: thread Slack 22/04/2026.',
    proposedStatus: 'IN_PROGRESS',
    analysisType: 'ANALYZABLE',
    errorDetails:
      'Errore nel recupero della chiave pubblica, con conseguente problema nella verifica del token. Errore individuato già per altri pod e non dipendente da problemi lato server o certificati.',
    downstreams: [INTEROP_DOWNSTREAMS.NESSUNO],
    finalActions: [],
    links: [
      {
        url: 'https://pagopaspa.slack.com/archives/C0A7F9XQAT0/p1776852764370739',
        name: 'Thread Slack 22/04/2026',
        type: 'SLACK',
      },
    ],
  }),
  interopK8sKnownError(REFS, {
    code: 'INTEROP_K8S_K8IBTPE_CLO-CON-SEN-MES',
    description: 'Connessione chiusa durante l’invio dei messaggi',
    regex: interopErrorLine('Failed to send messages:\\s*Closed connection\\b'),
    evidence: 'APPLICATION_LOGS',
    resolution: 'Risoluzione non documentata.',
    proposedStatus: 'IN_PROGRESS',
    analysisType: 'ANALYZABLE',
    errorDetails: 'La connessione si è chiusa durante l’invio dei messaggi.',
    downstreams: [INTEROP_DOWNSTREAMS.NESSUNO],
    finalActions: [],
    links: [
      {
        url: 'https://pagopaspa.slack.com/archives/C0A7F9XQAT0/p1782141390700849?thread_ts=1782140438.044029&cid=C0A7F9XQAT0',
        name: 'Thread Slack segnalazione 22/06/2026',
        type: 'SLACK',
      },
    ],
  }),
  interopK8sKnownError(REFS, {
    code: 'INTEROP_K8S_K8IBTPE_CON-TER-BY-ADM',
    description: 'Connessione terminata da un comando amministrativo',
    regex:
      'Error uncaughtException intercepted; Error detail: error: terminating connection due to administrator command',
    evidence: 'APPLICATION_LOGS',
    resolution: 'Risoluzione non documentata.',
    proposedStatus: 'IN_PROGRESS',
    analysisType: 'ANALYZABLE',
    errorDetails: 'La connessione al database è stata terminata da un comando amministrativo.',
    downstreams: [INTEROP_DOWNSTREAMS.NESSUNO],
    finalActions: [],
    links: [
      {
        url: 'https://pagopaspa.slack.com/archives/C0A7F9XQAT0/p1785766750028039',
        name: 'Thread Slack segnalazione 03/08/2026',
        type: 'SLACK',
      },
    ],
  }),
  interopK8sKnownError(REFS, {
    code: 'INTEROP_K8S_K8IBTPE_KAF-LOC-TIM',
    description: 'Errori di connessione al broker Kafka',
    regex: interopErrorLine('(?:KafkaJSLockTimeout:\\s*)?Timeout while acquiring lock\\b'),
    evidence: 'APPLICATION_LOGS',
    resolution: 'Risoluzione non documentata.',
    proposedStatus: 'IN_PROGRESS',
    analysisType: 'ANALYZABLE',
    errorDetails: 'Timeout nell’acquisizione del lock per la connessione al broker Kafka.',
    downstreams: [INTEROP_DOWNSTREAMS.NESSUNO],
    finalActions: [],
    links: [
      {
        url: 'https://pagopaspa.slack.com/archives/C0A7F9XQAT0/p1782292434822009?thread_ts=1782285078.543889&cid=C0A7F9XQAT0',
        name: 'Thread Slack 24/06/2026',
        type: 'SLACK',
      },
    ],
  }),
  interopK8sKnownError(REFS, {
    code: 'INTEROP_K8S_K8IBTPE_INV-JSO-PRO-NAM',
    description: 'JSON non valido nella richiesta',
    environments: ['test'],
    regex: interopErrorLine("Error in request: Expected property name or '\\}' in JSON at position \\d+"),
    evidence: 'APPLICATION_LOGS',
    resolution: 'Risoluzione non documentata. Riferimento: PIN-10491.',
    proposedStatus: 'IN_PROGRESS',
    analysisType: 'ANALYZABLE',
    errorDetails: 'Il corpo della richiesta non è un JSON valido.',
    downstreams: [INTEROP_DOWNSTREAMS.NESSUNO],
    finalActions: [],
    links: [
      { url: 'https://pagopa.atlassian.net/browse/PIN-10491', name: 'PIN-10491', type: 'JIRA' },
      {
        url: 'https://pagopaspa.slack.com/archives/C0A7F9XQAT0/p1782396934916859',
        name: 'Thread Slack segnalazione 25/06/2026',
        type: 'SLACK',
      },
    ],
  }),
  interopK8sKnownError(REFS, {
    code: 'INTEROP_K8S_K8IBTPE_KAF-HEA-UNK-MEM',
    description: 'Membro del consumer Kafka non riconosciuto dal coordinator',
    environments: ['prod'],
    regex: interopErrorLine(INTEROP_KAFKA_SIGNATURES.unknownMemberHeartbeat),
    evidence: 'APPLICATION_LOGS',
    resolution: 'Risoluzione non documentata. Riferimento: PIN-7325.',
    proposedStatus: 'IN_PROGRESS',
    analysisType: 'ANALYZABLE',
    errorDetails: 'Il coordinator del gruppo Kafka non riconosce il membro che invia l’heartbeat.',
    downstreams: [INTEROP_DOWNSTREAMS.NESSUNO],
    finalActions: [],
    links: [{ url: 'https://pagopa.atlassian.net/browse/PIN-7325', name: 'PIN-7325', type: 'JIRA' }],
  }),
  interopK8sKnownError(REFS, {
    code: 'INTEROP_K8S_K8IBTPE_UNE-CON-AFT-JSO',
    description: 'Contenuto inatteso dopo il JSON della richiesta',
    environments: ['prod'],
    regex: interopErrorLine('Error in request: Unexpected non-whitespace character after JSON at position \\d+'),
    evidence: 'APPLICATION_LOGS',
    resolution: 'Risoluzione non documentata.',
    proposedStatus: 'IN_PROGRESS',
    analysisType: 'ANALYZABLE',
    errorDetails: 'Il corpo della richiesta contiene altro testo dopo il JSON.',
    downstreams: [INTEROP_DOWNSTREAMS.NESSUNO],
    finalActions: [],
    links: [
      {
        url: 'https://pagopaspa.slack.com/archives/C0A7F9XQAT0/p1795682100367259',
        name: 'Thread Slack 26/11/2026',
        type: 'SLACK',
      },
    ],
  }),
];
