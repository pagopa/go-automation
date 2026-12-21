import { all, type KnownError, stepEvidenceMatches, varMatches } from '../../../../engine/index.js';
import { apiGwStatusIs, knownError } from '../../../../toolkits/send/index.js';

const OIDC_LAMBDA_ROWS = 'query-pn-oidcLambda';

export const KNOWN_ERRORS: ReadonlyArray<KnownError> = [
  knownError({
    code: 'SEND_APIGW_POAEA_MIS-ORI-PAR',
    description: 'Richiesta senza il parametro obbligatorio Origin, respinta da API Gateway',
    condition: all(
      apiGwStatusIs('400'),
      varMatches('apiGwErrorMessage', '^Missing required request parameters: \\[Origin\\]$'),
    ),
    resolution: 'Risoluzione non documentata.',
    level: 'warn',
    analysis: {
      proposedStatus: 'IN_PROGRESS',
      analysisType: 'ANALYZABLE',
      errorDetails: 'Messaggio presente nel campo errorMessage degli access log.',
      finalActions: [],
      links: [],
    },
  }),
  knownError({
    code: 'SEND_APIGW_POAEA_OID-STA-NOT-FOU',
    description: 'Stato OIDC non trovato in pn-oidcLambda',
    condition: all(
      apiGwStatusIs('400'),
      stepEvidenceMatches(OIDC_LAMBDA_ROWS, 'GenerateKoResponse this err: Oidc state not found\\b'),
    ),
    resolution: 'Risoluzione non documentata.',
    level: 'warn',
    analysis: {
      proposedStatus: 'IN_PROGRESS',
      analysisType: 'ANALYZABLE',
      finalActions: [],
      links: [
        {
          url: 'https://pagopaspa.slack.com/archives/C087KRMD16E/p1795010864888739',
          name: 'Thread Slack 18/11/2026',
          type: 'SLACK',
        },
      ],
    },
  }),
  knownError({
    code: 'SEND_APIGW_POAEA_ORI-NOT-ALL',
    description: 'Richiesta con un origin non consentito da pn-oidcLambda',
    condition: all(apiGwStatusIs('500'), stepEvidenceMatches(OIDC_LAMBDA_ROWS, 'Origin: [^\\s"\\\\]+ is not allowed')),
    resolution: 'Risoluzione non documentata. Errore segnalato allo SU il 17/11/2026.',
    level: 'warn',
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
