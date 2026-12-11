import { type lambda, SEND_ACCOUNTS } from '../../../../toolkits/send/index.js';

/** Lambda fed by the Kinesis event source mapping of the alarm. */
export const LAMBDA_FUNCTION: lambda.LambdaFunction = {
  name: 'pn-delivery-metadata-status-updater-lambda',
  logGroup: { account: SEND_ACCOUNTS.core, name: '/aws/lambda/pn-delivery-metadata-status-updater-lambda' },
  varPrefix: 'metadataStatusUpdater',
};

/** The runbook involves only the Lambda: no downstream log query is declared. */
export const DOWNSTREAMS: ReadonlyArray<lambda.LambdaDownstream> = [];
