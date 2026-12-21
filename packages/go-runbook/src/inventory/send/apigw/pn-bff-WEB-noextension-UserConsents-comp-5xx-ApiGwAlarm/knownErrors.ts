import { knownError } from '../../../../toolkits/send/index.js';
import { anyStepEvidenceMatches, type KnownError } from '../../../../engine/index.js';

/** The read of pn-bff: the row of a node and the other error rows of the same request. */
const BFF_ROWS: ReadonlyArray<string> = ['query-pn-bff', 'query-pn-bff.siblings'];
const NO_ACTION_READ_TIMEOUT =
  'Read timeout: nessuna azione per questa occorrenza. Azioni finali: verificare la ricorrenza dell’allarme nelle 24 ore precedenti prima di chiudere.';

export const KNOWN_ERRORS: ReadonlyArray<KnownError> = [
  knownError({
    code: 'SEND_APIGW_PBWEBNUCC5AGA_CON-OBS-AN-ERR',
    description: 'Problema momentaneo di connettività di pn-bff verso un microservizio interno',
    condition: anyStepEvidenceMatches(BFF_ROWS, '\\] The connection observed an error\\b'),
    resolution:
      'Potenziale problema di rete AWS fra i microservizi: nessuna azione per questa occorrenza. Azioni finali: verificare la ricorrenza dell’allarme nelle 24 ore precedenti prima di chiudere.',
    level: 'warn',
    analysis: {
      proposedStatus: 'IN_PROGRESS',
      analysisType: 'ANALYZABLE',
      finalActions: [],
      resources: [{ name: 'pn-bff' }],
      links: [
        {
          url: 'https://pagopaspa.slack.com/archives/C087KRMD16E/p1761915621076719',
          name: 'Thread Slack 31/10/2025',
          type: 'SLACK',
        },
      ],
    },
  }),
  knownError({
    code: 'SEND_APIGW_PBWEBNUCC5AGA_RET-EXH-REA-TIM',
    description: 'Retry esauriti di pn-bff per read timeout',
    condition: anyStepEvidenceMatches(
      BFF_ROWS,
      'Retries exhausted \\d+, with last Exception: nested exception is io\\.netty\\.handler\\.timeout\\.ReadTimeoutException\\b',
    ),
    resolution: NO_ACTION_READ_TIMEOUT,
    level: 'warn',
    analysis: {
      proposedStatus: 'IN_PROGRESS',
      analysisType: 'ANALYZABLE',
      finalActions: [],
      resources: [{ name: 'pn-bff' }],
      links: [],
    },
  }),
  knownError({
    code: 'SEND_APIGW_PBWEBNUCC5AGA_USE-CON-TOS-REA-TIM',
    description: 'Timeout di lettura di pn-bff sulla GET dei consensi TOS',
    condition: anyStepEvidenceMatches(
      BFF_ROWS,
      'WebClientRequestException: nested exception is io\\.netty\\.handler\\.timeout\\.ReadTimeoutException[\\s\\S]*Request to GET https?://[^\\s"\\\\]+/user-consents/v1/consents/TOS\\b',
    ),
    resolution: NO_ACTION_READ_TIMEOUT,
    level: 'warn',
    analysis: {
      proposedStatus: 'IN_PROGRESS',
      analysisType: 'ANALYZABLE',
      finalActions: [],
      resources: [{ name: 'pn-bff' }, { name: 'pn-user-attributes' }],
      links: [],
    },
  }),
];
