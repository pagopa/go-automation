import { type KnownError } from '../../../../engine/index.js';
import { knownError, lambda, lambdaLogEvidenceMatches } from '../../../../toolkits/send/index.js';
/**
 * Known errors for the pn-oidcLambda-LogInvocationErrors-Alarm runbook.
 */
export const KNOWN_ERRORS: ReadonlyArray<KnownError> = [
  ...lambda.LAMBDA_RUNTIME_KNOWN_ERRORS,
  knownError({
    code: 'SEND_LAMBDA_POLLIEA_ORI-NOT-ALL',
    description: 'Richiesta GET /oidc/authorize con un origin non consentito',
    condition: lambdaLogEvidenceMatches('Origin: [^\\s"\\\\]+ is not allowed'),
    title: 'pn-oidcLambda: origin non consentito (Origin: <origin> is not allowed)',
    resolution: 'Risoluzione non documentata. Errore segnalato allo SU il 17/11/2026.',
    details: [
      ['Errore', '{{vars.lastErrorMsg}}'],
      ['requestId', '{{vars.lambdaRequestId}}'],
    ],
    analysis: {
      proposedStatus: 'IN_PROGRESS',
      analysisType: 'ANALYZABLE',
      errorDetails:
        'Solitamente causato dall\u2019origin https://cittadini.notifichedigitali.it. (con il punto finale).',
      finalActions: [],
      links: [],
    },
  }),
];
