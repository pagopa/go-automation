/**
 * Runbook: pn-delivery-versioning-v1v21-sendnewnotification-lambda-LogInvocationErrors-Alarm
 */

import { ALARM_TIME_RANGE, CloudWatchLogsQueryStep, lambda } from '../../../../toolkits/send/index.js';
import type { Runbook } from '../../../../engine/index.js';

import { LAMBDA_FUNCTION, DOWNSTREAMS } from './knownServices.js';
import { KNOWN_ERRORS } from './knownErrors.js';

/**
 * What the alarm counts: the FATAL lines of the metric filter and the failed invocations of the Lambda `Errors`
 * metric. The `GENERIC_ERROR` of the 4xx answers relayed from pn-delivery is an INFO line and never raises it.
 */
const ERROR_QUERY = `fields @timestamp, @message, @requestId
| filter @message like /\\tFATAL\\t/
    or @message like /Task timed out/
    or @message like /(?i)Status:\\s*(timeout|error)/
    or @message like /(?i)OutOfMemory/
    or @message like /Invoke Error/
| sort @timestamp desc
| limit 1000`;

/**
 * Builds the pn-delivery-versioning-v1v21-sendnewnotification-lambda-LogInvocationErrors-Alarm runbook definition.
 *
 * @returns A validated {@link Runbook} ready for execution
 */
export function buildRunbook(): Runbook {
  return lambda.createSendLambdaAlarmRunbook({
    id: 'pn-delivery-versioning-v1v21-sendnewnotification-lambda-LogInvocationErrors-Alarm',
    metadata: {
      name: 'pn-delivery-versioning-v1v21-sendnewnotification-lambda-LogInvocationErrors-Alarm',
      description:
        'Analizza le invocazioni fallite della lambda pn-delivery-versioning-v1v21-sendnewnotification-lambda, che inoltra le nuove notifiche v1/v2.1 a pn-delivery.',
      version: '1.0.0',
      type: 'alarm-resolution',
      team: 'GO',
      tags: ['lambda', 'pn-delivery-versioning-v1v21-sendnewnotification-lambda', 'pn-delivery', 'versioning'],
    },
    lambda: LAMBDA_FUNCTION,
    errorQueryStep: new CloudWatchLogsQueryStep({
      id: 'query-lambda-errors',
      label: 'Query log Lambda per errori',
      logGroups: [LAMBDA_FUNCTION.logGroup],
      query: ERROR_QUERY,
      timeRangeFromParams: ALARM_TIME_RANGE,
      logGroupResolutionMode: 'search-configured-profiles',
      traceMetadata: { queryKind: 'lambda-error-scan' },
    }),
    downstreams: DOWNSTREAMS,
    knownErrors: KNOWN_ERRORS,
  });
}
