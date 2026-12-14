import { type apigw, SEND_ACCOUNTS, type AccountLogGroup } from '../../../../toolkits/send/index.js';

export const API_GW_LOG_GROUP: AccountLogGroup = {
  account: SEND_ACCOUNTS.core,
  name: {
    prod: 'pn-bff-microsvc-prod-BffMicroservicePublicWebAPI-8Y6ZXNO6NRW5-PublicApiLogGroup-WgESVfe1onxD',
    uat: 'pn-bff-microsvc-uat-BffMicroservicePublicWebAPI-1N9XOYC9J00B8-PublicApiLogGroup-VDqU8OOEj7e6',
  },
};

// Keep warning stack traces and outgoing invocations, without collecting DEBUG payloads.
const SERVICE_QUERY = `{{FILTER_CLAUSE}}
| filter level = 'ERROR' or level = 'WARN' or @message like 'Invoking external service'
| sort @timestamp asc
| limit 10000
| display @timestamp, level, @message, trace_id, \`AWS-XRAY-TRACE-ID\``;

export const ENTRY_SERVICE: apigw.ApiGwService = {
  name: 'pn-bff',
  varPrefix: 'bff',
  logGroup: { account: SEND_ACCOUNTS.core, name: '/aws/ecs/pn-bff' },
  executionLogGroup: {
    account: SEND_ACCOUNTS.core,
    name: { prod: 'API-Gateway-Execution-Logs_m93sy9txx7/unique', uat: 'API-Gateway-Execution-Logs_img1w6sk7b/unique' },
  },
  queryOverride: SERVICE_QUERY,
};

export const REACHABLE_SERVICES: ReadonlyArray<apigw.ApiGwService> = [
  {
    name: 'pn-delivery',
    varPrefix: 'delivery',
    logGroup: { account: SEND_ACCOUNTS.core, name: '/aws/ecs/pn-delivery' },
    queryOverride: SERVICE_QUERY,
  },
  {
    name: 'pn-external-registries',
    varPrefix: 'externalRegistries',
    logGroup: { account: SEND_ACCOUNTS.core, name: '/aws/ecs/pn-external-registries' },
    queryOverride: SERVICE_QUERY,
  },
  {
    name: 'pn-data-vault',
    varPrefix: 'dataVault',
    logGroup: { account: SEND_ACCOUNTS.confinfo, name: '/aws/ecs/pn-data-vault-sep' },
    queryOverride: SERVICE_QUERY,
  },
  {
    name: 'pn-external-registries-checkout',
    varPrefix: 'checkout',
    logGroup: { account: SEND_ACCOUNTS.core, name: '/aws/ecs/pn-external-registries-checkout' },
    queryOverride: SERVICE_QUERY,
  },
];
