/**
 * Known services for the pn-external-registries-OneTrust-downstream-detection-Alarm runbook.
 */

/** Application service whose logs contain the OneTrust downstream errors. */

import { type downstream, type service, SEND_DOWNSTREAMS, SEND_ACCOUNTS } from '../../../../toolkits/send/index.js';

/** Application service whose logs carry the downstream markers. */
export const SERVICE: service.ServiceDescriptor = {
  name: 'pn-external-registries',
  varPrefix: 'externalRegistries',
  logGroup: { account: SEND_ACCOUNTS.core, name: '/aws/ecs/pn-external-registries' },
};

/** Downstream this runbook diagnoses. */
export const DOWNSTREAM: downstream.DownstreamSelector = {
  kind: 'named',
  name: SEND_DOWNSTREAMS.ONE_TRUST,
  emittedAs: 'OneTrust',
};
