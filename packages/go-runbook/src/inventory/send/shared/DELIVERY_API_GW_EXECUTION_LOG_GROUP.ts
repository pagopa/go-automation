import { SEND_ACCOUNTS, type AccountLogGroup } from '../../../toolkits/send/index.js';

/**
 * API Gateway execution log group shared by the delivery public API alarms.
 *
 * Format: `API-Gateway-Execution-Logs_<restApiId>/<stageName>`.
 * Keep this aligned with the deployed API Gateway RestApiId and stage.
 */
export const DELIVERY_API_GW_EXECUTION_LOG_GROUP: AccountLogGroup = {
  account: SEND_ACCOUNTS.core,
  name: { prod: 'API-Gateway-Execution-Logs_64pohg7bg0/unique', uat: 'API-Gateway-Execution-Logs_k6tj47klpa/unique' },
};
