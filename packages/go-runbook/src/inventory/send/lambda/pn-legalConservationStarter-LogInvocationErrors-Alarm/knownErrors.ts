/**
 * Known errors for the pn-legalConservationStarter-LogInvocationErrors-Alarm runbook.
 *
 * Shared runtime cases (timeout / out-of-memory) are spread in from
 * `lambda.LAMBDA_RUNTIME_KNOWN_ERRORS`; the cases below are alarm-specific,
 * matched on the log rows of the invocation, and replace the shared timeout they explain.
 */
import { knownError, lambda, lambdaLogEvidenceMatches } from '../../../../toolkits/send/index.js';
import { all, varEquals, type KnownError } from '../../../../engine/index.js';

const CSOST_WARN = "\\[DOWNSTREAM\\] Service CSost Ingestion returned errors.{0,80}?code: 'E_GEN_9999'.{0,80}?";
const LAMBDA_TIMEOUT = 'SEND_LAMBDA_COMMON_LAM-TIM';

export const KNOWN_ERRORS: ReadonlyArray<KnownError> = [
  knownError({
    code: 'SEND_LAMBDA_PLCSLIEA_KON-HOS-NOT-FOU-TIM',
    description: 'Host di CSost non risolto, con il timeout della Lambda',
    supersedes: [LAMBDA_TIMEOUT],
    condition: all(
      lambdaLogEvidenceMatches(`${CSOST_WARN}No such host is known`),
      varEquals('lambdaErrorCategory', 'timeout'),
    ),
    title: 'Errore temporaneo Konecta con conseguente timeout della richiesta',
    resolution: 'Valutare la durata della problematica, nel caso in oggetto (04/06), nessuna azione da intraprendere.',
    details: [
      ['Duration', '{{vars.lambdaDurationMs}} ms'],
      ['requestId', '{{vars.lambdaRequestId}}'],
    ],
    analysis: {
      proposedStatus: 'IN_PROGRESS',
      analysisType: 'ANALYZABLE',
      finalActions: [],
      links: [
        {
          url: 'https://pagopaspa.slack.com/archives/C087KRMD16E/p1780585332874189',
          name: 'Thread Slack 04/06/2026',
          type: 'SLACK',
        },
      ],
    },
  }),
  knownError({
    code: 'SEND_LAMBDA_PLCSLIEA_CSO-CON-ATT-FAI',
    description: 'Timeout di connessione verso CSost di Konecta',
    supersedes: [LAMBDA_TIMEOUT],
    condition: all(
      lambdaLogEvidenceMatches(
        `${CSOST_WARN}A connection attempt failed because the connected party did not properly respond`,
      ),
      lambdaLogEvidenceMatches('CSOST Service error'),
    ),
    title: 'Error: CSOST Service error dopo il timeout di connessione a CSost',
    resolution: 'Risoluzione non documentata. Vedi il thread Slack 11/12/2026.',
    details: [['requestId', '{{vars.lambdaRequestId}}']],
    analysis: {
      proposedStatus: 'IN_PROGRESS',
      analysisType: 'ANALYZABLE',
      errorDetails:
        'Ulteriore caso di timeout di connessione. In alcuni casi il problema non compromette il completamento dell’esecuzione della lambda, in altri manda la lambda in timeout. Gli errori si presentano all’interno di esecuzioni che vengono concluse utilizzando oltre il 90% della memoria a disposizione della lambda.',
      finalActions: [],
      links: [
        {
          url: 'https://pagopaspa.slack.com/archives/C087KRMD16E/p1797008958599749',
          name: 'Thread Slack 11/12/2026',
          type: 'SLACK',
        },
      ],
    },
  }),
  ...lambda.LAMBDA_RUNTIME_KNOWN_ERRORS,
];
