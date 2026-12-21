/**
 * Runbook: pn-legalConservationStarter-CSost-downstream-detection-Alarm
 */

import { ALARM_TIME_RANGE, CloudWatchLogsQueryStep, lambda } from '../../../../toolkits/send/index.js';
import type { Runbook } from '../../../../engine/index.js';

import { LAMBDA_FUNCTION, DOWNSTREAMS } from './knownServices.js';
import { KNOWN_ERRORS } from './knownErrors.js';

/**
 * What the alarm counts, the JSON rows with level ERROR, and the failures of the runtime. The WARN and INFO rows of a
 * downstream call come with the reconstruction of the invocation: they are not errors of their own.
 */
const ERROR_QUERY = `fields @timestamp, @message, @requestId
| filter level = 'ERROR'
    or @message like /Task timed out/
    or @message like /(?i)Status:\\s*(timeout|error)/
    or @message like /"type":"platform\\.report".*"status":"(timeout|error)"/
    or @message like /(?i)OutOfMemory/
| sort @timestamp desc
| limit 1000`;

/**
 * Builds the pn-legalConservationStarter-CSost-downstream-detection-Alarm runbook definition.
 *
 * @returns A validated {@link Runbook} ready for execution
 */
export function buildRunbook(): Runbook {
  return lambda.createSendLambdaAlarmRunbook({
    id: 'pn-legalConservationStarter-CSost-downstream-detection-Alarm',
    metadata: {
      name: 'pn-legalConservationStarter-CSost-downstream-detection-Alarm',
      description:
        'Analizza gli errori della lambda pn-legalConservationStarter nelle chiamate al servizio di conservazione CSost di Konecta.',
      version: '1.0.0',
      type: 'alarm-resolution',
      team: 'GO',
      tags: ['lambda', 'pn-legalConservationStarter', 'downstream', 'konecta', 'csost'],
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
