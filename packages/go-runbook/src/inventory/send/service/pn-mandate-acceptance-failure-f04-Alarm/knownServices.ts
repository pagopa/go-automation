/**
 * Known services and CloudWatch queries for the pn-mandate acceptance alarm.
 */

import { type service, SEND_ACCOUNTS } from '../../../../toolkits/send/index.js';

/** Mirrors the four fields of the alarm metric filter and projects the `trace_id` the trace query needs. */
const MANDATE_ACCEPTANCE_FAILURE_F04_QUERY = `filter level = 'ERROR' and aud_type = 'AUD_DL_ACCEPT' and mandate_workflow_type = 'CIE' and error_category = 'FR04'
| sort @timestamp asc
| limit 1000
| display @timestamp, level, message, @message, trace_id, aud_type, mandate_workflow_type, error_category`;

/** Retrieves every pn-mandate log carrying the trace selected by the first query. */
const MANDATE_TRACE_QUERY = `filter @message like '{{TRACE_ID}}'
| sort @timestamp asc
| limit 10000
| display @timestamp, level, message, @message, trace_id`;

/** Application service whose logs contain CIE mandate-acceptance failures. */
export const SERVICE: service.ServiceDescriptor = {
  name: 'pn-mandate',
  varPrefix: 'mandate',
  logGroup: { account: SEND_ACCOUNTS.core, name: '/aws/ecs/pn-mandate' },
  queryOverride: MANDATE_ACCEPTANCE_FAILURE_F04_QUERY,
  traceQueryOverride: MANDATE_TRACE_QUERY,
};
