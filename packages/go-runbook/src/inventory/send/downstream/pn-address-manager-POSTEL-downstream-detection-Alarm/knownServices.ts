/**
 * Known services for the pn-address-manager-POSTEL-downstream-detection-Alarm runbook.
 */

/** Application service whose logs contain the POSTEL downstream errors. */

import {
  type AccountLogGroup,
  type downstream,
  type service,
  SEND_DOWNSTREAMS,
  SEND_ACCOUNTS,
} from '../../../../toolkits/send/index.js';

export const ADDRESS_MANAGER_LOG_GROUP: AccountLogGroup = {
  account: SEND_ACCOUNTS.confinfo,
  name: '/aws/ecs/pn-address-manager',
};

/** Application service whose logs carry the downstream markers. */
export const SERVICE: service.ServiceDescriptor = {
  name: 'pn-address-manager',
  varPrefix: 'addressManager',
  logGroup: ADDRESS_MANAGER_LOG_GROUP,
};

/** Downstream this runbook diagnoses. */
export const DOWNSTREAM: downstream.DownstreamSelector = {
  kind: 'named',
  name: SEND_DOWNSTREAMS.CONSOLIDATORE_POSTALE,
  emittedAs: 'POSTEL',
};
