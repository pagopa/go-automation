/**
 * Known services for the pn-service-desk-alb-alarm runbook.
 */

import { type service, SEND_ACCOUNTS } from '../../../../toolkits/send/index.js';

/** Application service whose logs are the primary diagnostic source. */
export const SERVICE: service.ServiceDescriptor = {
  name: 'pn-service-desk',
  varPrefix: 'serviceDesk',
  logGroup: { account: SEND_ACCOUNTS.core, name: '/aws/ecs/pn-service-desk' },
};
