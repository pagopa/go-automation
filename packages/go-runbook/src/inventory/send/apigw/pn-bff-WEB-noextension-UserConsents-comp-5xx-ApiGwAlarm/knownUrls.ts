/**
 * Known URLs for the pn-bff-WEB-noextension-UserConsents-comp-5xx-ApiGwAlarm runbook.
 */

import type { apigw } from '../../../../toolkits/send/index.js';

/** Internal calls of pn-bff and pn-user-attributes for the consents and the privacy notices. */
export const KNOWN_URLS: ReadonlyArray<apigw.KnownUrl> = [
  {
    url: '^https?://[^/:]+(?::\\d+)?/user-consents(?:/|$)',
    matchType: 'regex',
    target: 'pn-user-attributes',
    description: 'Chiamate interne di pn-bff verso pn-user-attributes per i consensi.',
  },
  {
    url: '^https?://[^/:]+(?::\\d+)?/ext-registry(?:-private)?(?:/|$)',
    matchType: 'regex',
    target: 'pn-external-registries',
    description: 'Chiamate interne verso pn-external-registries, incluse le privacy notice.',
  },
  {
    url: '^https?://[^/:]+(?::\\d+)?/datavault-private(?:/|$)',
    matchType: 'regex',
    target: 'pn-data-vault',
    description: 'Chiamate interne verso pn-data-vault-sep.',
  },
];
