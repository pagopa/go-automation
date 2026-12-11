import { interop, type InteropApiGwAlarm } from '../../../../toolkits/interop/index.js';

export const INTEROP_API_1_0_5XX_ALARM: InteropApiGwAlarm = interop.apigw.defineInteropApiGwAlarm({
  runbookKey: 'interop-api-1.0-apigw-5xx',
  serviceName: 'interop-be-api-gateway',
  varPrefix: 'apiGateway',
  apiGwProfileId: 'interop-api-gateway-m2m-v1-5xx',
  apiGwIds: { prod: 'j7a3n4u3gf', test: 'fisbquqw6a', att: '41nrhbrnz2' },
  alarmName: (environment) => `interop-api-1.0-${environment}-apigw-5xx`,
});
