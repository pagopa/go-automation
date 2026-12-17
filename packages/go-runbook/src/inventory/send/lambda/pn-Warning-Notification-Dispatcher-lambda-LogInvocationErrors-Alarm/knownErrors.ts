import type { KnownError } from '../../../../engine/index.js';
import { knownError, lambda, lambdaLogEvidenceMatches } from '../../../../toolkits/send/index.js';

/** Known errors of the Lambda that routes warnings and reports to the Slack channels. */
export const KNOWN_ERRORS: ReadonlyArray<KnownError> = [
  knownError({
    code: 'SEND_LAMBDA_PWNDLLIEA_NO-ROU-MAT',
    description: 'Rotta mancante per l’inoltro di un report sul canale Slack',
    condition: lambdaLogEvidenceMatches('ValueError: No route matched the warning message'),
    title: 'Rotta mancante per l’inoltro del messaggio su Slack',
    resolution: 'Risoluzione non documentata.',
    details: [['Errore', '{{vars.lambdaErrorMessage}}']],
    analysis: {
      proposedStatus: 'IN_PROGRESS',
      analysisType: 'ANALYZABLE',
      finalActions: [],
      links: [
        {
          url: 'https://pagopaspa.slack.com/archives/C087KRMD16E/p1793608398914699',
          name: 'Thread Slack 02/11/2026',
          type: 'SLACK',
        },
        {
          url: 'https://pagopaspa.slack.com/archives/C087KRMD16E/p1796120080725969',
          name: 'Thread Slack 01/12/2026',
          type: 'SLACK',
        },
      ],
    },
  }),
  knownError({
    code: 'SEND_LAMBDA_PWNDLLIEA_ROU-PAR-CAC',
    description: 'Lettura dalla cache del parametro con le rotte non riuscita',
    condition: lambdaLogEvidenceMatches('RuntimeError: Unable to read routing parameter from cache'),
    title: 'Parametro delle rotte non leggibile dalla cache',
    resolution: 'Risoluzione non documentata.',
    details: [['Errore', '{{vars.lambdaErrorMessage}}']],
    analysis: {
      proposedStatus: 'IN_PROGRESS',
      analysisType: 'ANALYZABLE',
      finalActions: [],
      links: [],
    },
  }),
  knownError({
    code: 'SEND_LAMBDA_PWNDLLIEA_SLA-CHA-NOT-FOU',
    description: 'Slack non trova il canale di destinazione del messaggio (channel_not_found)',
    condition: lambdaLogEvidenceMatches('RuntimeError: Slack API error: .{0,20}channel_not_found'),
    title: 'Canale Slack di destinazione non trovato',
    resolution: 'Risoluzione non documentata.',
    details: [['Errore', '{{vars.lambdaErrorMessage}}']],
    analysis: {
      proposedStatus: 'IN_PROGRESS',
      analysisType: 'ANALYZABLE',
      finalActions: [],
      links: [],
    },
  }),
  ...lambda.LAMBDA_RUNTIME_KNOWN_ERRORS,
];
