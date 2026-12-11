import type { lambda } from '../../../../toolkits/send/index.js';

export const LAMBDA_LOG_GROUP = '/aws/lambda/Lambda-DailyExport-DynamoDbTable';

export const LAMBDA_FUNCTION: lambda.LambdaFunction = {
  name: 'Lambda-DailyExport-DynamoDbTable',
  logGroup: LAMBDA_LOG_GROUP,
  varPrefix: 'dailyExport',
};
