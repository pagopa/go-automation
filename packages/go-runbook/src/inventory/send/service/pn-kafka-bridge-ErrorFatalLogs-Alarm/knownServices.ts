import { type service, SEND_ACCOUNTS } from '../../../../toolkits/send/index.js';

/**
 * ERROR and FATAL logs, one row per distinct message: pn-kafka-bridge can repeat the same message thousands of times
 * in a few minutes, which would fill the read and hide the other errors.
 */
const KAFKA_BRIDGE_ERROR_QUERY = `filter level = 'ERROR' or level = 'FATAL'
| sort @timestamp asc
| display @timestamp, level, trace_id, message, @message
| dedup message
| limit 1000`;

export const SERVICE: service.ServiceDescriptor = {
  name: 'pn-kafka-bridge',
  varPrefix: 'kafkaBridge',
  logGroup: { account: SEND_ACCOUNTS.core, name: '/aws/ecs/pn-kafka-bridge' },
  queryOverride: KAFKA_BRIDGE_ERROR_QUERY,
};
