import {
  all,
  anyStepEvidenceMatches,
  type KnownError,
  stepEvidenceMatches,
  varMatches,
} from '../../../../engine/index.js';
import {
  downstreamMarkerPattern,
  apiGwStatusIs,
  knownError,
  SEND_DOWNSTREAMS,
} from '../../../../toolkits/send/index.js';
/**
 * Known errors for the pn-delivery-push-B2B-ApiGwAlarm runbook.
 */
export const KNOWN_ERRORS: ReadonlyArray<KnownError> = [
  knownError({
    code: 'SEND_APIGW_PDPB2BAGA_SAF-FIL-NOT-FOU',
    description: 'Download legal fact richiesto prima che il file sia disponibile su SafeStorage',
    condition: all(
      apiGwStatusIs('404'),
      stepEvidenceMatches('query-pn-delivery-push', 'File not found from safeStorage fileKey='),
    ),
    title: 'File not found from safeStorage fileKey=<filekey>',
    resolution:
      'Monitorare l\u2019allarme per individuare i cxId pi\u00F9 frequenti o nuovi. Riferimenti ai thread Slack indicati nella pagina.',
    details: [['Downstream', 'SafeStorage']],
    analysis: {
      proposedStatus: 'COMPLETED',
      analysisType: 'ANALYZABLE',
      resources: [{ name: 'pn-ss' }],
      finalActions: [],
      links: [],
    },
  }),
  knownError({
    code: 'SEND_APIGW_PDPB2BAGA_SAF-OBJ-RES-ALR-IN-PRO',
    description: 'Richiesta duplicata di restore documento su SafeStorage/S3',
    condition: anyStepEvidenceMatches(
      ['query-pn-safestorage', 'query-pn-delivery-push'],
      'Object restore is already in progress.*Status Code: 409',
    ),
    title: 'Object restore is already in progress (S3 409)',
    resolution: 'Thread Slack: 26/03/2026',
    details: [['Downstream', 'SafeStorage/S3']],
    analysis: {
      proposedStatus: 'COMPLETED',
      analysisType: 'ANALYZABLE',
      resources: [{ name: 'pn-ss' }],
      finalActions: [],
      links: [],
    },
  }),
  knownError({
    code: 'SEND_APIGW_PDPB2BAGA_DOW-SEL-503-SER-UNA',
    description: 'SelfcarePG non disponibile durante chiamata da pn-data-vault',
    condition: anyStepEvidenceMatches(
      ['query-pn-data-vault', 'query-pn-delivery-push'],
      downstreamMarkerPattern('SelfcarePG', { status: '503 Service Unavailable' }),
    ),
    title: '[DOWNSTREAM] Service SelfcarePG returned errors=503 Service Unavailable',
    resolution:
      'Se l\u2019errore si protrae nel tempo \u00E8 necessario contattare gli opportuni contatti Downstream per Selfcare.',
    details: [['Downstream', 'Selfcare']],
    analysis: {
      proposedStatus: 'COMPLETED',
      analysisType: 'ANALYZABLE',
      downstreams: [SEND_DOWNSTREAMS.SELFCARE],
      finalActions: [],
      links: [],
    },
  }),
  knownError({
    code: 'SEND_APIGW_PDPB2BAGA_DEL-PUS-END-REQ-TIM-504',
    description: 'Timeout dell’API Gateway in attesa della risposta del backend',
    condition: all(apiGwStatusIs('504'), varMatches('apiGwErrorMessage', 'Endpoint request timed out')),
    title: 'API Gateway 504 - Endpoint request timed out',
    resolution: 'Risoluzione non documentata.',
    analysis: { proposedStatus: 'IN_PROGRESS', analysisType: 'ANALYZABLE', finalActions: [], links: [] },
  }),
  knownError({
    code: 'SEND_APIGW_PDPB2BAGA_SAF-DOC-KEY-NOT-PRE-IN-DB',
    description: 'File key presente su SafeStorage ma non trovata in fase di recupero',
    condition: anyStepEvidenceMatches(
      ['query-pn-safestorage', 'query-pn-delivery-push'],
      "Document key not present in DB '[^']+'",
    ),
    title: "Document key not present in DB '<filename>'",
    resolution: 'Thread Slack 23/10/2026.',
    details: [['Downstream', 'SafeStorage']],
    analysis: {
      proposedStatus: 'IN_PROGRESS',
      analysisType: 'ANALYZABLE',
      resources: [{ name: 'pn-ss' }],
      finalActions: [],
      links: [
        {
          url: 'https://pagopaspa.slack.com/archives/C064KJYNLPL/p1792760901223939',
          name: 'Thread Slack 23/10/2026',
          type: 'SLACK',
        },
      ],
    },
  }),
  knownError({
    code: 'SEND_APIGW_PDPB2BAGA_SAF-STO-FIL-GON',
    description:
      'Il documento richiesto è stato rimosso da Safe Storage (410 Gone) per superamento dei termini di conservazione',
    condition: stepEvidenceMatches('query-pn-delivery-push', 'File deleted from safeStorage fileKey='),
    title: 'File deleted from safeStorage fileKey=<filekey>',
    resolution: 'Risoluzione non documentata.',
    details: [
      ['Endpoint', '{{vars.apiGwHttpMethod}} {{vars.apiGwPath}}'],
      ['Downstream', 'SafeStorage'],
    ],
    analysis: {
      proposedStatus: 'IN_PROGRESS',
      analysisType: 'ANALYZABLE',
      resources: [{ name: 'pn-ss' }],
      finalActions: [],
      links: [],
    },
  }),
  knownError({
    code: 'SEND_APIGW_PDPB2BAGA_S3-CON-CON-OPE',
    description: 'S3 respinge con 409 il restore del documento richiesto da Safe Storage',
    condition: stepEvidenceMatches(
      'query-pn-safestorage',
      'A conflicting conditional operation is currently in progress against this resource.*Status Code: 409',
    ),
    title: 'A conflicting conditional operation is currently in progress against this resource (S3 409)',
    resolution:
      'Errore sporadico restituito da AWS: nel caso analizzato le richieste successive con lo stesso cxId sono state completate con successo.',
    details: [
      ['Endpoint', '{{vars.apiGwHttpMethod}} {{vars.apiGwPath}}'],
      ['Downstream', 'SafeStorage/S3'],
    ],
    analysis: {
      proposedStatus: 'IN_PROGRESS',
      analysisType: 'ANALYZABLE',
      resources: [{ name: 'pn-ss' }],
      finalActions: [],
      links: [],
    },
  }),
  knownError({
    code: 'SEND_APIGW_PDPB2BAGA_SAF-STO-FIL-KEY-MAL',
    description: 'La richiesta del client contiene una fileKey che non rispetta il formato accettato da Safe Storage',
    condition: stepEvidenceMatches('query-pn-safestorage', '_getFile\\.fileKey: must match'),
    title: 'Safe Storage - fileKey malformata nella richiesta',
    resolution: 'Risoluzione non documentata.',
    details: [['Endpoint', '{{vars.apiGwHttpMethod}} {{vars.apiGwPath}}']],
    analysis: {
      proposedStatus: 'IN_PROGRESS',
      analysisType: 'ANALYZABLE',
      resources: [{ name: 'pn-ss' }],
      finalActions: [],
      links: [],
    },
  }),
  knownError({
    code: 'SEND_APIGW_PDPB2BAGA_SAF-STO-DIR-BUF-MEM',
    description: 'Memoria direct buffer esaurita su Safe Storage',
    condition: stepEvidenceMatches('query-pn-safestorage', 'Cannot reserve \\d+ bytes of direct buffer memory'),
    title: 'Safe Storage - direct buffer memory esaurita',
    resolution: 'Risoluzione non documentata.',
    details: [
      ['Endpoint', '{{vars.apiGwHttpMethod}} {{vars.apiGwPath}}'],
      ['Errore', '{{vars.safestorageErrorMsg}}'],
    ],
    analysis: {
      proposedStatus: 'IN_PROGRESS',
      analysisType: 'ANALYZABLE',
      resources: [{ name: 'pn-ss' }],
      finalActions: [],
      links: [],
    },
  }),
  knownError({
    code: 'SEND_APIGW_PDPB2BAGA_DEL-SER-UNA-503',
    description: 'pn-delivery risponde 503 a pn-delivery-push alla lettura della notifica',
    condition: stepEvidenceMatches(
      'query-pn-delivery-push',
      'delivery-private/notifications/[^ ]+ method=GET statusCode=503 SERVICE_UNAVAILABLE',
    ),
    title: 'pn-delivery - 503 Service Unavailable',
    resolution: 'Risoluzione non documentata.',
    details: [
      ['Endpoint', '{{vars.apiGwHttpMethod}} {{vars.apiGwPath}}'],
      ['Errore', '{{vars.deliveryPushErrorMsg}}'],
    ],
    analysis: {
      proposedStatus: 'IN_PROGRESS',
      analysisType: 'ANALYZABLE',
      finalActions: [],
      links: [],
    },
  }),
  knownError({
    code: 'SEND_APIGW_PDPB2BAGA_DEL-DAT-VAU-HTM-RES',
    description: 'pn-delivery riceve da pn-data-vault una pagina HTML con errore 502 o 503 al posto del JSON',
    condition: stepEvidenceMatches(
      'query-pn-delivery',
      'datavault-private/[^ ]+ method=GET statusCode=50[23] [A-Z_]+ and body=<html>',
    ),
    title: 'pn-data-vault non disponibile - risposta HTML a pn-delivery (502/503)',
    resolution: 'Risoluzione non documentata.',
    details: [
      ['Endpoint', '{{vars.apiGwHttpMethod}} {{vars.apiGwPath}}'],
      ['Errore', '{{vars.deliveryErrorMsg}}'],
    ],
    analysis: {
      proposedStatus: 'IN_PROGRESS',
      analysisType: 'ANALYZABLE',
      finalActions: [],
      links: [],
    },
  }),
  knownError({
    code: 'SEND_APIGW_PDPB2BAGA_DEL-DAT-VAU-REA-TIM',
    description: 'pn-delivery va in timeout chiamando pn-data-vault',
    condition: stepEvidenceMatches(
      'query-pn-delivery',
      'I/O error on [A-Z]+ request for ["\\\\]*http://[^\\s"\\\\]+/datavault-private/v1/recipients/internal["\\\\]*: Read timed out',
    ),
    title: 'pn-delivery - ReadTimeout verso pn-data-vault',
    resolution: 'Risoluzione non documentata.',
    details: [
      ['Endpoint', '{{vars.apiGwHttpMethod}} {{vars.apiGwPath}}'],
      ['Errore', '{{vars.deliveryErrorMsg}}'],
    ],
    analysis: {
      proposedStatus: 'IN_PROGRESS',
      analysisType: 'ANALYZABLE',
      finalActions: [],
      links: [],
    },
  }),
];
