import { type lambda, SEND_ACCOUNTS } from '../../../../toolkits/send/index.js';

/** The runbook documents this Lambda log group; the alarm name is not the function name. */
export const LAMBDA_FUNCTION: lambda.LambdaFunction = {
  name: 'pn-cdc-preproc-data-quality-filter',
  logGroup: { account: SEND_ACCOUNTS.core, name: '/aws/lambda/pn-cdc-preproc-data-quality-filter' },
  varPrefix: 'cdcPreprocDataQualityFilter',
};

/** Firehose and S3 are not requestId-correlatable microservice log groups. */
export const DOWNSTREAMS: ReadonlyArray<lambda.LambdaDownstream> = [];
