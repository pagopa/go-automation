import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import type { GOLogsInsightsResultField } from '@pagopa/go-aws/cloudwatch-logs/insights';
import { GOLogger } from '@pagopa/go-common/logging';

import { RunbookEngine } from '../../../../../engine/index.js';
import { createTestServiceRegistry } from '../../../../../toolkits/send/index.js';
import { logGroupIn } from '../../../../../__tests__/helpers/logGroupIn.js';
import { withSameReaderAccounts } from '../../../../../__tests__/helpers/withSameReaderAccounts.js';
import { API_GW_LOG_GROUP } from '../knownServices.js';
import { buildRunbook } from '../runbook.js';

const ACCESS_LOG_ROW: ReadonlyArray<GOLogsInsightsResultField> = Object.entries({
  status: '500',
  errorMessage: '-',
  authorizerStatus: '500',
  authorizerLatency: '10012',
  integrationServiceStatus: '-',
  requestId: 'request-authorizer-timeout',
  xrayTraceId: 'Root=1-6a7593ba-7496b2865ca36ac86dcb98e3',
  httpMethod: 'GET',
  path: '/delivery-push/IUN/legal-facts',
}).map(([field, value]) => ({ field, value }));

describe('pn-delivery-push-B2B-ApiGwAlarm authorizer', () => {
  it('classifies a 10 second authorizer failure as a timeout', async () => {
    const calls: string[] = [];
    const services = withSameReaderAccounts(
      createTestServiceRegistry({
        cloudWatchLogs: {
          query: async (
            logGroups: ReadonlyArray<string>,
          ): Promise<ReadonlyArray<ReadonlyArray<GOLogsInsightsResultField>>> => {
            await Promise.resolve();
            calls.push(...logGroups);
            return logGroups.includes(logGroupIn(API_GW_LOG_GROUP)) ? [ACCESS_LOG_ROW] : [];
          },
        },
      }),
    );

    const result = await new RunbookEngine(new GOLogger()).execute(
      buildRunbook(),
      new Map([
        ['startTime', '2026-12-14T07:41:00.000Z'],
        ['endTime', '2026-12-14T07:56:00.000Z'],
      ]),
      services,
    );

    assert.strictEqual(result.status, 'completed');
    assert.deepStrictEqual(
      result.detections.map((detection) => detection.knownError.code),
      ['SEND_APIGW_COMMON_API-GW-AUT-TIM'],
    );
    assert.ok(!calls.includes('/aws/ecs/pn-delivery-push'));
  });
});
