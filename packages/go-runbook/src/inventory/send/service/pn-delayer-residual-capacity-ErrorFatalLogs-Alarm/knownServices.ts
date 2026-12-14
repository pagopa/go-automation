import { type service, SEND_ACCOUNTS } from '../../../../toolkits/send/index.js';
import { DELAYER_ERROR_QUERY } from '../../shared/DELAYER_ERROR_QUERY.js';

export const SERVICE: service.ServiceDescriptor = {
  name: 'pn-delayer-residual-capacity-job',
  varPrefix: 'delayerResidualCapacityJob',
  logGroup: { account: SEND_ACCOUNTS.core, name: '/aws/ecs/pn-delayer-residual-capacity-job' },
  queryOverride: DELAYER_ERROR_QUERY,
};
