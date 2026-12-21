import { apigw } from '../../../../toolkits/send/index.js';

// Verified child alarm: GET and PUT of /v2/tos-privacy and /v1/pg/tos-privacy. Public paths may include /bff.
const USER_CONSENTS_SCOPE_FILTER = `filter httpMethod in ['GET', 'PUT'] and (
  resourcePath in ['/v2/tos-privacy', '/v1/pg/tos-privacy']
  or ((not ispresent(resourcePath) or resourcePath = '-') and path like /^\\/(bff\\/)?(v2\\/tos-privacy|v1\\/pg\\/tos-privacy)$/)
)`;

/** Restrict the access log to the four requests of the alarm. */
export const USER_CONSENTS_QUERY_PROFILE: apigw.ApiGwQueryProfile = {
  ...apigw.SEND_API_GW_PROFILE,
  id: 'send-bff-user-consents',
  accessLog: {
    ...apigw.SEND_API_GW_PROFILE.accessLog,
    query: `${USER_CONSENTS_SCOPE_FILTER}
| ${apigw.SEND_API_GW_PROFILE.accessLog.query}`,
  },
};
