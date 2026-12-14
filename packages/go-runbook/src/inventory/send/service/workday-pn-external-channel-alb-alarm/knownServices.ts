/**
 * Known services for the workday-pn-external-channel-alb-alarm runbook.
 */

import { type service, SEND_ACCOUNTS } from '../../../../toolkits/send/index.js';

/**
 * Application service whose logs are the primary diagnostic source.
 */
export const SERVICE: service.ServiceDescriptor = {
  name: 'pn-external-channel',
  varPrefix: 'externalChannel',
  logGroup: { account: SEND_ACCOUNTS.confinfo, name: '/aws/ecs/pn-external-channel' },
};
