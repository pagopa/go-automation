/**
 * Known services for the pn-national-registries-INAD-downstream-detection-Alarm runbook.
 */

/** Application service whose logs contain the INAD downstream errors. */

import { type downstream, type service, SEND_DOWNSTREAMS, SEND_ACCOUNTS } from '../../../../toolkits/send/index.js';

/** Application service whose logs carry the downstream markers. */
export const SERVICE: service.ServiceDescriptor = {
  name: 'pn-national-registries',
  varPrefix: 'nationalRegistries',
  logGroup: { account: SEND_ACCOUNTS.core, name: '/aws/ecs/pn-national-registries' },
};

/** Downstream this runbook diagnoses. */
export const DOWNSTREAM: downstream.DownstreamSelector = {
  kind: 'named',
  name: SEND_DOWNSTREAMS.INAD,
  excludedStatusCodes: [404],
};
