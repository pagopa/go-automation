/**
 * Known services for the personal-data-vault-SelfcarePG-downstream-detection-Alarm runbook.
 */

/** Application service whose SEP log group contains the SelfcarePG downstream errors. */

import { type downstream, type service, SEND_DOWNSTREAMS, SEND_ACCOUNTS } from '../../../../toolkits/send/index.js';

/** Application service whose logs carry the downstream markers. */
export const SERVICE: service.ServiceDescriptor = {
  name: 'pn-data-vault',
  varPrefix: 'dataVault',
  logGroup: { account: SEND_ACCOUNTS.confinfo, name: '/aws/ecs/pn-data-vault-sep' },
};

/** Downstream this runbook diagnoses. */
export const DOWNSTREAM: downstream.DownstreamSelector = {
  kind: 'named',
  name: SEND_DOWNSTREAMS.SELFCARE,
  emittedAs: 'SelfcarePG',
  errorLevelOnly: true,
  matchStructuredMessage: true,
};
