import { SEND_ACCOUNTS, type lambda } from '../../../../toolkits/send/index.js';

import { LAMBDA_LOG_GROUP } from './knownServices.js';

/** Error signatures from Confluence v1 and the observed timeout REPORT. */
const ERROR_QUERY = `fields @timestamp, @requestId, @message
| filter @message like 'ERROR'
    or @message like /(?i)timed?\\s*out/
    or @message like /(?i)Status:\\s*timeout/
| sort @timestamp asc
| limit 1000`;

/** Reads the Lambda in the SEND core and confinfo accounts of the execution environment. */
export const LAMBDA_LOG_READER: Omit<lambda.QueryLambdaAcrossAccountsConfig, 'queryKind'> = {
  queryProfileId: 'send',
  logGroup: LAMBDA_LOG_GROUP,
  errorQuery: ERROR_QUERY,
  sources: {
    subject: 'Lambda-DailyExport-DynamoDbTable',
    accounts: [SEND_ACCOUNTS.core, SEND_ACCOUNTS.confinfo],
    scope: 'every-account',
  },
  labels: {
    errors: 'Query errori Lambda core e confinfo',
    invocation: 'Query invocazione Lambda core e confinfo',
    narrative: 'Lambda logs in core and confinfo',
    report: 'Log Lambda verificati in core e confinfo',
  },
  errorVars: { checked: 'dailyExportSourcesChecked', total: 'dailyExportErrorLogCount' },
};
