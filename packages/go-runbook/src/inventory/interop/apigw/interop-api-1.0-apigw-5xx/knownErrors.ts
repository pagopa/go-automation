import { any, anyStepEvidenceMatches, not, stepEvidenceMatches, type KnownError } from '../../../../engine/index.js';
import { createInteropApiGwKnownErrorFactory } from '../../../../toolkits/interop/index.js';

import { INTEROP_API_1_0_5XX_ALARM as alarm } from './alarmDefinition.js';
const knownError = createInteropApiGwKnownErrorFactory({
  apiGatewayStepId: alarm.stepIds.queryApiGwAggregates,
  applicationLogsStepId: alarm.stepIds.queryApplicationLogs,
  cidTrackerStepId: alarm.stepIds.queryCidTracker,
  varPrefix: alarm.varPrefix,
  applicationLogsLabel: 'Log API gateway',
});
const LOG_STEP_IDS = [alarm.stepIds.queryApplicationLogs, alarm.stepIds.queryCidTracker];
/** Read on the CID tracker, where each element holds the rows of one request. */
const UNAUTHORIZED_WITHOUT_EXPIRED_TOKEN =
  '^(?!.*TokenExpiredError: jwt expired).*Token verification failed - status 401';

export const KNOWN_ERRORS: ReadonlyArray<KnownError> = [
  knownError({
    code: 'INTEROP_APIGW_IA10PA5_API-TIM',
    description: 'Timeout dell’integrazione API Gateway con risposta 504',
    regex: 'Execution failed due to a timeout error',
    evidence: 'API_GATEWAY',
    resolution:
      'Vedi i commenti della card PIN-10908. In alcuni casi potrebbero non esserci errori sul microservizio di backend (analisi Watchtower del 05/10/2026).',
    proposedStatus: 'IN_PROGRESS',
    finalActions: [],
    links: [{ url: 'https://pagopa.atlassian.net/browse/PIN-10908', name: 'PIN-10908', type: 'JIRA' }],
  }),
  knownError({
    code: 'INTEROP_APIGW_IA10PA5_BAC-INT-TIM-504',
    description: 'Timeout del backend: l\u2019integrazione restituisce 504 ad API Gateway',
    regex: '"field":"integrationStatus","value":"504"\\},\\{"field":"integrationError","value":"-"\\}',
    evidence: 'API_GATEWAY',
    resolution: 'Risoluzione non documentata.',
    proposedStatus: 'IN_PROGRESS',
    finalActions: [],
    links: [],
  }),
  knownError({
    code: 'INTEROP_APIGW_IA10PA5_BAC-SER-UNA-503',
    description: 'Backend non disponibile: l’integrazione restituisce 503 ad API Gateway',
    regex: '"field":"integrationStatus","value":"503"\\},\\{"field":"integrationError","value":"-"\\}',
    evidence: 'API_GATEWAY',
    resolution:
      'Risoluzione non documentata. Le occorrenze in Collaudo del 18/10/2026, del 06/11/2026 e del 30/11/2026 sono state ignorate per la manutenzione AWS «EKS Fargate pod evictions».',
    proposedStatus: 'IN_PROGRESS',
    finalActions: [],
    links: [],
  }),
  knownError({
    code: 'INTEROP_APIGW_IA10PA5_API-CON-RES',
    description: 'Errore di rete fra API Gateway e il backend (Connection reset by peer) con risposta 504',
    regex: 'Execution failed due to a network error communicating with endpoint: Connection reset by peer',
    evidence: 'API_GATEWAY',
    resolution:
      'Risoluzione non documentata. Le analisi Watchtower delle occorrenze in Collaudo fra il 19/09/2026 e il 01/10/2026 lo trattano come errore isolato lato API Gateway.',
    proposedStatus: 'IN_PROGRESS',
    finalActions: [],
    links: [],
  }),
  knownError({
    code: 'INTEROP_APIGW_IA10PA5_NET-ERR',
    description: 'Errore di rete (read ECONNRESET) in interop-be-api-gateway',
    regex: 'errors: 009-9991, Unexpected error - original error: Error: read ECONNRESET',
    resolution: 'Vedi la card PIN-10449.',
    proposedStatus: 'IN_PROGRESS',
    finalActions: [],
    links: [{ url: 'https://pagopa.atlassian.net/browse/PIN-10449', name: 'PIN-10449', type: 'JIRA' }],
  }),
  knownError({
    code: 'INTEROP_APIGW_IA10PA5_SOC-HAN-UP',
    description: 'Connessione chiusa dal microservizio chiamato (socket hang up) in interop-be-api-gateway',
    regex: 'errors: 009-9991, Unexpected error - original error: Error: socket hang up',
    resolution: 'Risoluzione non documentata.',
    proposedStatus: 'IN_PROGRESS',
    finalActions: [],
    links: [],
  }),
  knownError({
    code: 'INTEROP_APIGW_IA10PA5_CON-REF-TIM',
    description: 'Connessione non riuscita verso il microservizio chiamato (connect ECONNREFUSED o ETIMEDOUT)',
    regex: 'errors: 009-9991, Unexpected error - original error: Error: connect (?:ECONNREFUSED|ETIMEDOUT)\\b',
    resolution:
      'Risoluzione non documentata. Per l’occorrenza in Produzione del 06/11/2026 l’analisi Watchtower indica come causa probabile la Pod Eviction programmata da EKS; quelle in Collaudo del 30/11/2026 sono state ignorate per la manutenzione AWS «EKS Fargate pod evictions».',
    proposedStatus: 'IN_PROGRESS',
    finalActions: [],
    links: [],
  }),
  knownError({
    code: 'INTEROP_APIGW_IA10PA5_DOW-ERR-500',
    description: 'Il microservizio chiamato da interop-be-api-gateway risponde 500',
    regex: 'errors: 009-9991, Unexpected error - original error: Unexpected error - status 500',
    resolution:
      'Risoluzione non documentata. L’occorrenza in Produzione del 01/10/2026 è stata ignorata per il rilascio della versione 2.23.0.',
    proposedStatus: 'IN_PROGRESS',
    finalActions: [],
    links: [],
  }),
  knownError({
    code: 'INTEROP_APIGW_IA10PA5_TOK-EXP',
    description: 'Token JWT scaduto',
    regex: 'Token verification failed: TokenExpiredError: jwt expired',
    resolution:
      'Vedi la card PIN-7903 (duplicato: PIN-7962). Una volta applicata la fix proposta per PIN-7903 “verrà restituito un 401 e non un 500 su apigw”: da verificare se il 401 dovrà risalire fino all’apigw o meno.',
    proposedStatus: 'IN_PROGRESS',
    finalActions: [],
    links: [
      { url: 'https://pagopa.atlassian.net/browse/PIN-7903', name: 'PIN-7903', type: 'JIRA' },
      { url: 'https://pagopa.atlassian.net/browse/PIN-7962', name: 'PIN-7962', type: 'JIRA' },
    ],
  }),
  knownError({
    code: 'INTEROP_APIGW_IA10PA5_VAL-ERR-INV-NAM',
    description: 'Errore di validazione: Invalid at "name"',
    regex: 'errors: 009-9991, Unexpected error - original error: Validation error: Invalid at \\W*name',
    resolution: 'Vedi la card PIN-10456.',
    proposedStatus: 'IN_PROGRESS',
    finalActions: [],
    links: [
      { url: 'https://pagopa.atlassian.net/browse/PIN-10456', name: 'PIN-10456', type: 'JIRA' },
      {
        url: 'https://pagopaspa.slack.com/archives/C0A7F9XQAT0/p1782225800369029',
        name: 'Thread Invalid at name 23/06/2026',
        type: 'SLACK',
      },
    ],
  }),
  knownError({
    code: 'INTEROP_APIGW_IA10PA5_KAF-LOC-TIM',
    description: 'Timeout di connessione al broker Kafka (KafkaJSLockTimeout)',
    regex: 'KafkaJSLockTimeout: Timeout while acquiring lock',
    resolution: 'Risoluzione non documentata.',
    proposedStatus: 'IN_PROGRESS',
    finalActions: [],
    links: [
      {
        url: 'https://pagopaspa.slack.com/archives/C0A7F9XQAT0/p1782294254007559?thread_ts=1782285078.543889&cid=C0A7F9XQAT0',
        name: 'Thread KafkaJSLockTimeout 24/06/2026',
        type: 'SLACK',
      },
    ],
  }),
  knownError({
    code: 'INTEROP_APIGW_IA10PA5_ERR-GET-PUB-KEY',
    description: 'Errore nel recupero della chiave pubblica durante la validazione del token',
    regex:
      'Error getting public key|errors: 009-9991, Unexpected error - original error: Token verification failed - status 401',
    // The 401 alone does not tell the two token errors apart: with an expired token it is not a missing public key.
    guard: any(
      anyStepEvidenceMatches(LOG_STEP_IDS, 'Error getting public key'),
      stepEvidenceMatches(alarm.stepIds.queryCidTracker, UNAUTHORIZED_WITHOUT_EXPIRED_TOKEN),
      not(anyStepEvidenceMatches(LOG_STEP_IDS, 'TokenExpiredError: jwt expired')),
    ),
    resolution: 'Risoluzione non documentata.',
    proposedStatus: 'IN_PROGRESS',
    finalActions: [],
    links: [
      {
        url: 'https://pagopaspa.slack.com/archives/C0A7F9XQAT0/p1793015735871399',
        name: 'Thread public key 26/10/2026',
        type: 'SLACK',
      },
    ],
  }),
];
