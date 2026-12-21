/**
 * Known errors for the pn-b2bAuthorizerLambda-LogInvocationErrors-Alarm runbook.
 *
 * Shared runtime cases (timeout / out-of-memory) are spread in from
 * `lambda.LAMBDA_RUNTIME_KNOWN_ERRORS`; the cases below are alarm-specific,
 * matched on the log rows.
 */
import { knownError, lambda, lambdaLogEvidenceMatches } from '../../../../toolkits/send/index.js';
import type { KnownError } from '../../../../engine/index.js';

export const KNOWN_ERRORS: ReadonlyArray<KnownError> = [
  ...lambda.LAMBDA_RUNTIME_KNOWN_ERRORS,
  knownError({
    code: 'SEND_LAMBDA_PB2ALLIEA_JSO-CIR-STR',
    description: 'TypeError di JSON.stringify() su un oggetto con riferimento circolare',
    condition: lambdaLogEvidenceMatches(
      'TypeError: Converting circular structure to JSON[\\s\\S]*?at JSON\\.stringify \\(<anonymous>\\)\\W+at Logger\\.error \\(/var/task/src/app/modules/logger/index\\.js:',
    ),
    title: 'TypeError: Converting circular structure to JSON',
    resolution:
      "Errore noto, già segnalato a Infra SEND. L'analisi si conclude in autonomia dal team GO, senza altro confronto.",
    details: [['requestId', '{{vars.lambdaRequestId}}']],
    analysis: {
      proposedStatus: 'IN_PROGRESS',
      analysisType: 'ANALYZABLE',
      finalActions: [],
      links: [
        {
          url: 'https://pagopaspa.slack.com/archives/C087KRMD16E/p1796899199612279',
          name: 'Thread Slack 10/12/2026',
          type: 'SLACK',
        },
      ],
    },
  }),
];
