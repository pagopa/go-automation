/**
 * Known services for the emd-downstream-detection-Alarm runbook.
 */

/** Application service whose logs contain EMD (Multicanalità) downstream errors. */

import { type downstream, type service, SEND_ACCOUNTS } from '../../../../toolkits/send/index.js';

/** Application service whose logs carry the downstream markers. */
export const SERVICE: service.ServiceDescriptor = {
  name: 'pn-emd-integration',
  varPrefix: 'emdIntegration',
  logGroup: { account: SEND_ACCOUNTS.core, name: '/aws/ecs/pn-emd-integration' },
};

/** Downstream this runbook diagnoses. */
export const DOWNSTREAM: downstream.DownstreamSelector = { kind: 'any' };
