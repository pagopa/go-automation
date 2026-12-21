/**
 * Known errors for the pn-legalConservationStarter-CSost-downstream-detection-Alarm runbook.
 *
 * Shared runtime cases (timeout / out-of-memory) are spread in from
 * `lambda.LAMBDA_RUNTIME_KNOWN_ERRORS`; the cases below are alarm-specific,
 * matched on the log rows of the invocation.
 */
import { knownError, lambda, lambdaLogEvidenceMatches } from '../../../../toolkits/send/index.js';
import { all, not, type KnownError } from '../../../../engine/index.js';

const CSOST_SERVICE_ERROR = 'CSOST Service error';
const CSOST_TIMEOUT =
  "\\[DOWNSTREAM\\] Service CSost Ingestion returned errors.{0,80}?code: 'E_GEN_9999'.{0,80}?Timeout expired";

export const KNOWN_ERRORS: ReadonlyArray<KnownError> = [
  ...lambda.LAMBDA_RUNTIME_KNOWN_ERRORS,
  knownError({
    code: 'SEND_LAMBDA_PLCSCDDA_CSO-ING-TIM',
    description: 'Timeout del servizio CSost di Konecta (E_GEN_9999)',
    condition: all(lambdaLogEvidenceMatches(CSOST_SERVICE_ERROR), lambdaLogEvidenceMatches(CSOST_TIMEOUT)),
    title: 'Error: CSOST Service error preceduto dal timeout E_GEN_9999 di CSost',
    resolution: 'Risoluzione non documentata. Da rivedere.',
    details: [['requestId', '{{vars.lambdaRequestId}}']],
    analysis: {
      proposedStatus: 'IN_PROGRESS',
      analysisType: 'ANALYZABLE',
      errorDetails:
        'Nell’analisi del 07/12/2026 l’errore si è ripetuto più volte all’interno della stessa analisi, senza compromettere il risultato finale.',
      finalActions: [],
      links: [],
    },
  }),
  knownError({
    code: 'SEND_LAMBDA_PLCSCDDA_CSO-SER-ERR',
    description: 'Errore del servizio CSost di Konecta',
    condition: all(lambdaLogEvidenceMatches(CSOST_SERVICE_ERROR), not(lambdaLogEvidenceMatches(CSOST_TIMEOUT))),
    title: 'Error: CSOST Service error',
    resolution: 'Risoluzione non documentata. Da rivedere.',
    details: [['requestId', '{{vars.lambdaRequestId}}']],
    analysis: {
      proposedStatus: 'IN_PROGRESS',
      analysisType: 'ANALYZABLE',
      finalActions: [],
      links: [
        {
          url: 'https://pagopaspa.slack.com/archives/C087KRMD16E/p1796652304725839',
          name: 'Thread Slack 07/12/2026',
          type: 'SLACK',
        },
      ],
    },
  }),
  knownError({
    code: 'SEND_LAMBDA_PLCSCDDA_KON-503-HTM-RES',
    description: 'Konecta risponde 503 con una pagina HTML',
    condition: all(
      lambdaLogEvidenceMatches("Unexpected token '<'.{0,40}<html>.{0,40}is not valid JSON"),
      lambdaLogEvidenceMatches('KONECTA-LEGAL-CONSERVATION.{0,400}?status.{0,8}:503\\b'),
    ),
    title: "SyntaxError: Unexpected token '<' sulla risposta 503 di Konecta",
    resolution: 'Risoluzione non documentata. Riferimento: PN-22848.',
    details: [['requestId', '{{vars.lambdaRequestId}}']],
    analysis: {
      proposedStatus: 'IN_PROGRESS',
      analysisType: 'ANALYZABLE',
      errorDetails:
        'Konecta ha restituito continui 503 con una pagina HTML; la lambda registra come errore la lettura della risposta come JSON (PN-22848).',
      finalActions: [],
      links: [
        { url: 'https://pagopa.atlassian.net/browse/PN-22848', name: 'PN-22848', type: 'JIRA' },
        {
          url: 'https://pagopaspa.slack.com/archives/C087KRMD16E/p1796917045617729',
          name: 'Thread Slack 10/12/2026',
          type: 'SLACK',
        },
      ],
    },
  }),
];
