/**
 * Known errors for the pn-delivery-versioning-v1v21-sendnewnotification-lambda-LogInvocationErrors-Alarm runbook.
 *
 * The documented timeout supersedes the shared generic timeout case with its resolution; the remaining shared
 * runtime cases (out-of-memory) are spread in.
 */
import { type KnownError, varEquals } from '../../../../engine/index.js';
import { knownError, lambda } from '../../../../toolkits/send/index.js';

export const KNOWN_ERRORS: ReadonlyArray<KnownError> = [
  knownError({
    code: 'SEND_LAMBDA_PDVV121SLLIEA_SPO-LAM-TIM',
    description: 'Timeout della Lambda nella chiamata a pn-delivery',
    supersedes: ['SEND_LAMBDA_COMMON_LAM-TIM'],
    condition: varEquals('lambdaErrorCategory', 'timeout'),
    title: 'Timeout pn-delivery-versioning-v1v21-sendnewnotification-lambda',
    resolution:
      'Non ci sono state ulteriori occorrenze del timeout, quindi si può parlare di un caso sporadico e non critico. Nessuna azione da intraprendere.',
    details: [
      ['Duration', '{{vars.lambdaDurationMs}} ms'],
      ['requestId', '{{vars.lambdaRequestId}}'],
    ],
    analysis: {
      proposedStatus: 'COMPLETED',
      analysisType: 'ANALYZABLE',
      errorDetails: 'Errore causato dal timeout della lambda nella chiamata al ms pn-delivery.',
      finalActions: [],
      links: [],
    },
  }),
  ...lambda.LAMBDA_RUNTIME_KNOWN_ERRORS,
];
