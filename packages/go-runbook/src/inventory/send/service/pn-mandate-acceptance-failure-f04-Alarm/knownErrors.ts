/**
 * Known errors for the pn-mandate-acceptance-failure-f04-Alarm runbook.
 */
import { knownError, SEND_DOWNSTREAMS } from '../../../../toolkits/send/index.js';
import { all, any, type KnownError, stepEvidenceMatches, varMatches } from '../../../../engine/index.js';

/** The whole audit message of the failed acceptance: a row that only quotes it, in a stack trace, is another error. */
const CIE_VALIDATION_FAILURE =
  '^\\[AUD_DL_ACCEPT\\] FAILURE - CIE Data validation error: KO_EXC_GENERATE_CMSSIGNEDDATA$';

/**
 * The other rows the failed request logs. The first four describe the same failure; the last two are warnings that
 * accepted requests log as well. Any other row of the trace stays unrecognized, also when it quotes the same code.
 */
const FAILURE_TRACE_MESSAGES = [
  '^Ending process CieCheckerImpl\\.validateMandate\\(\\) with errors=org\\.bouncycastle\\.cms\\.CMSException - Message: Error in generating CMSSignedData',
  '^CIE Checker error identified: KO_EXC_GENERATE_CMSSIGNEDDATA -> ',
  '^Ending process _acceptIOMandate with errors=CIE Data validation error: KO_EXC_GENERATE_CMSSIGNEDDATA',
  '^pn-exception 422 catched problem=class Problem \\{\\s+type: GENERIC_ERROR\\s+status: 422\\s+title: CIE Data validation error: KO_EXC_GENERATE_CMSSIGNEDDATA\\s',
  '^missing trace_id$',
  '^Signature verification failed\\.$',
].join('|');

/** The single known error documented by the source page. */
export const KNOWN_ERRORS: ReadonlyArray<KnownError> = [
  knownError({
    code: 'SEND_SERVICE_PMAFF04A_CIE-CMS-GEN-FAI',
    description: 'Accettazione delega CIE fallita per dati CIE non validi',
    // The step of each branch sets its level: the error scan on the root, the trace read below it.
    condition: all(
      varMatches('mandateErrorMsg', CIE_VALIDATION_FAILURE),
      any(
        stepEvidenceMatches('query-pn-mandate', 'KO_EXC_GENERATE_CMSSIGNEDDATA'),
        varMatches('mandateTraceErrorMsg', FAILURE_TRACE_MESSAGES),
      ),
    ),
    title: 'Accettazione delega CIE: validazione dei dati CIE fallita',
    resolution: 'Risoluzione non documentata.',
    level: 'warn',
    details: [
      ['Servizio', 'pn-mandate'],
      ['Workflow', 'CIE'],
      ['Categoria errore', 'FR04'],
      ['Errore', '{{vars.mandateErrorMsg}}'],
      ['Trace ID', '{{vars.mandateTraceId}}'],
    ],
    analysis: {
      proposedStatus: 'IN_PROGRESS',
      analysisType: 'ANALYZABLE',
      errorDetails:
        'Errore HTTP 422 CIE_INTEGRITY_ERROR: validazione dei dati CIE fallita con KO_EXC_GENERATE_CMSSIGNEDDATA durante l’accettazione della delega.',
      downstreams: [SEND_DOWNSTREAMS.NESSUNO],
      finalActions: [],
      links: [
        {
          url: 'https://pagopaspa.slack.com/archives/C064KJYNLPL/p1783419057598799',
          name: 'Thread Slack del 07/07/2026',
          type: 'SLACK',
        },
      ],
    },
  }),
];
