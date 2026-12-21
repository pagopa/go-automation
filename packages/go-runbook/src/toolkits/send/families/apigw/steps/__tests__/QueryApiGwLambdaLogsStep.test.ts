import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { GOLogsInsightsResultField } from '@pagopa/go-aws/cloudwatch-logs/insights';
import { QueryApiGwLambdaLogsStep } from '../QueryApiGwLambdaLogsStep.js';
import { createTestServiceRegistry, SEND_ACCOUNTS } from '../../../../index.js';
import type { OperationalContext } from '../../../../../common/services/OperationalContext.js';
import { EMPTY_RUNBOOK_READS } from '../../../../../../engine/reads/EMPTY_RUNBOOK_READS.js';
import { withSameReaderAccounts } from '../../../../../../__tests__/helpers/withSameReaderAccounts.js';

const ID = 'a2240f30-32dc-407d-80d9-4fd363aeaeb4';
const OTHER_ID = 'b2240f30-32dc-407d-80d9-4fd363aeaeb4';
// The routes of the versioning Lambda of the stream API: the v2.9 routes use an HTTP integration.
const STREAM_LAMBDA_PATHS = /^\/delivery-progresses\/(?:v2\.[3-8]\/)?streams(?:\/|$)/;
const row = (fields: Record<string, string>): GOLogsInsightsResultField[] =>
  Object.entries(fields).map(([field, value]) => ({ field, value }));
const step = new QueryApiGwLambdaLogsStep({
  id: 'lambda',
  label: 'Lambda',
  logGroup: { account: SEND_ACCOUNTS.core, name: '/aws/lambda/stream-test' },
  requestIdField: 'authorizerRequestId',
});

function context(
  rows: GOLogsInsightsResultField[][],
  query: unknown = async () => {
    await Promise.resolve();
    return [];
  },
): OperationalContext {
  return {
    executionId: 'test',
    startedAt: new Date(),
    vars: new Map(),
    recoveredErrors: [],
    reads: EMPTY_RUNBOOK_READS,
    readPolicy: 'partial',
    params: new Map([
      ['startTime', '2026-10-16T08:10:00Z'],
      ['endTime', '2026-10-16T08:20:00Z'],
    ]),
    stepResults: new Map([['query-api-gw-logs', rows]]),
    services: withSameReaderAccounts(createTestServiceRegistry({ cloudWatchLogs: { query } })),
  };
}

describe('QueryApiGwLambdaLogsStep', () => {
  it('queries only failing authorizer invocation IDs, deduplicates and uses configured source resolution', async () => {
    const failed = row({ status: '500', authorizerStatus: '500', authorizerRequestId: ID });
    let calls = 0;
    const ctx = context(
      [failed, failed, row({ status: '500', authorizerStatus: '200', authorizerRequestId: OTHER_ID })],
      async (groups: string[], query: string, _time: unknown, options: unknown) => {
        await Promise.resolve();
        calls++;
        assert.deepEqual(groups, ['/aws/lambda/stream-test']);
        assert.match(query, new RegExp(ID));
        assert.equal(query.split(ID).length, 2);
        assert.ok(!query.includes(OTHER_ID));
        assert.deepEqual(options, { partialResults: true, logGroupResolutionMode: 'search-configured-profiles' });
        return [
          row({ '@requestId': ID, '@message': 'REPORT RequestId: test Status: timeout' }),
          row({ '@requestId': OTHER_ID, '@message': 'Unrelated error' }),
        ];
      },
    );
    const result = await step.execute(ctx);
    assert.equal(result.success, true);
    assert.equal(result.output?.length, 1);
    assert.equal(result.vars?.['lambda'], 'queried');
    assert.equal(result.next, undefined);
    assert.equal(calls, 1);
    assert.deepEqual(step.getTraceInfo(ctx)['logGroups'], ['/aws/lambda/stream-test']);
  });

  for (const id of ['-', '', 'N/A', "x' or true", 'not-a-uuid']) {
    it(`skips missing or unsafe invocation identifier ${JSON.stringify(id)}`, async () => {
      const result = await step.execute(
        context([row({ authorizerStatus: '500', authorizerRequestId: id })], () => assert.fail('Unexpected query')),
      );
      assert.equal(result.vars?.['lambda'], 'no-request-id');
      assert.deepEqual(result.output, []);
    });
  }

  it('distinguishes unavailable queries from empty completed queries', async () => {
    const rows = [row({ authorizerStatus: '500', authorizerRequestId: ID })];
    const unavailable = await step.execute(
      context(rows, async () => {
        await Promise.resolve();
        throw new Error('AccessDenied');
      }),
    );
    assert.equal(unavailable.vars?.['lambda'], 'unavailable');
    assert.equal(unavailable.vars?.['lambda-reason'], 'AccessDenied');
    assert.equal(unavailable.next, undefined);
    const empty = await step.execute(context(rows));
    assert.equal(empty.vars?.['lambda'], 'queried');
    assert.deepEqual(empty.output, []);
  });

  it('queries versioning by integrationRequestId for client errors too', async () => {
    const versioning = new QueryApiGwLambdaLogsStep({
      id: 'versioning',
      label: 'Versioning',
      logGroup: { account: SEND_ACCOUNTS.core, name: '/aws/lambda/versioning-test' },
      requestIdField: 'integrationRequestId',
      pathPattern: STREAM_LAMBDA_PATHS,
    });
    const ctx = context(
      [row({ status: '403', integrationRequestId: ID, path: '/delivery-progresses/v2.3/streams/test/events' })],
      async (_groups: unknown, query: string) => {
        await Promise.resolve();
        assert.match(query, new RegExp(ID));
        return [
          row({ '@requestId': ID, '@message': 'PN_GENERIC_ERROR AxiosError: Request failed with status code 403' }),
        ];
      },
    );
    const controller = new AbortController();
    const result = await versioning.execute({ ...ctx, signal: controller.signal });
    assert.equal(result.output?.length, 1);
    assert.equal(result.vars?.['versioning'], 'queried');
  });

  it('does not scan successful requests and reads more than 100 identifiers in batches', async () => {
    const success = await step.execute(
      context([row({ authorizerStatus: '200', authorizerRequestId: ID })], () => assert.fail('Unexpected query')),
    );
    assert.equal(success.vars?.['lambda'], 'no-request-id');
    const ids = Array.from(
      { length: 101 },
      (_, index) => `${index.toString(16).padStart(8, '0')}-32dc-407d-80d9-4fd363aeaeb4`,
    );
    const queries: string[] = [];
    const result = await step.execute(
      context(
        ids.map((id) => row({ authorizerStatus: '500', authorizerRequestId: id })),
        async (_groups: unknown, query: string) => {
          await Promise.resolve();
          queries.push(query);
          if (queries.length === 2) throw new Error('ThrottlingException');
          return [row({ '@requestId': ids[0] ?? '', '@message': 'REPORT RequestId: test Status: timeout' })];
        },
      ),
    );
    assert.equal(queries.length, 2);
    assert.equal(result.vars?.['lambda'], 'queried');
    assert.equal(result.output?.length, 1);
    // The batch that failed is unavailable for its identifier only.
    assert.deepEqual(
      result.coverage?.map(({ reason, identifiers }) => [reason, identifiers]),
      [['unavailable', [{ kind: 'requestId', value: ids[100] }]]],
    );
  });

  it('names the API Gateway request of an invocation in the gaps of its batch', async () => {
    const invocations = Array.from(
      { length: 101 },
      (_, index) => `${index.toString(16).padStart(8, '0')}-32dc-407d-80d9-4fd363aeaeb4`,
    );
    const gatewayRequestId = 'c2240f30-32dc-407d-80d9-4fd363aeaeb4';
    let calls = 0;
    const result = await step.execute(
      context(
        invocations.map((id, index) =>
          row({
            authorizerStatus: '500',
            authorizerRequestId: id,
            requestId:
              index === 100 ? gatewayRequestId : `${index.toString(16).padStart(8, '0')}-0000-4000-8000-000000000000`,
          }),
        ),
        async () => {
          await Promise.resolve();
          calls += 1;
          if (calls === 2) throw new Error('ThrottlingException');
          return [];
        },
      ),
    );
    assert.deepEqual(
      result.coverage?.map(({ identifiers }) => identifiers),
      [[{ kind: 'requestId', value: gatewayRequestId }]],
    );
  });

  it('tests every path from the start with a global path pattern, run after run', async () => {
    const global = new QueryApiGwLambdaLogsStep({
      id: 'global',
      label: 'Global',
      logGroup: { account: SEND_ACCOUNTS.core, name: '/aws/lambda/global-test' },
      requestIdField: 'integrationRequestId',
      pathPattern: /^\/token$/g,
    });
    const queries: string[] = [];
    const rows = [
      row({ status: '400', integrationRequestId: ID, path: '/token' }),
      row({ status: '400', integrationRequestId: OTHER_ID, path: '/token' }),
    ];
    const read = async (_groups: unknown, query: string): Promise<never[]> => {
      await Promise.resolve();
      queries.push(query);
      return [];
    };
    await global.execute(context(rows, read));
    await global.execute(context(rows, read));
    assert.equal(queries.length, 2);
    for (const query of queries) {
      assert.match(query, new RegExp(ID));
      assert.match(query, new RegExp(OTHER_ID));
    }
  });

  it('keeps the sticky semantics of a path pattern', async () => {
    const sticky = new QueryApiGwLambdaLogsStep({
      id: 'sticky',
      label: 'Sticky',
      logGroup: { account: SEND_ACCOUNTS.core, name: '/aws/lambda/sticky-test' },
      requestIdField: 'integrationRequestId',
      pathPattern: /\/token/y,
    });
    const result = await sticky.execute(
      context([row({ status: '400', integrationRequestId: ID, path: '/oidc/token' })], () =>
        assert.fail('Unexpected Lambda query'),
      ),
    );
    assert.equal(result.vars?.['sticky'], 'no-request-id');
  });

  it('does not read invocations of requests without a numeric failing status', async () => {
    for (const authorizerStatus of ['-', 'n/a']) {
      const result = await step.execute(
        context([row({ status: '500', authorizerStatus, authorizerRequestId: ID })], () =>
          assert.fail('Unexpected Lambda query'),
        ),
      );
      assert.equal(result.vars?.['lambda'], 'no-request-id');
    }
    const missing = await step.execute(
      context([row({ status: '500', authorizerRequestId: ID })], () => assert.fail('Unexpected Lambda query')),
    );
    assert.equal(missing.vars?.['lambda'], 'no-request-id');
  });

  it('reports missing upstream output and invalid time ranges', async () => {
    const ctx = context([]);
    assert.equal((await step.execute({ ...ctx, stepResults: new Map() })).success, false);
    const invalid = context([row({ authorizerStatus: '500', authorizerRequestId: ID })]);
    assert.equal((await step.execute({ ...invalid, params: new Map() })).success, false);
  });
  it('does not read versioning Lambda logs for the v2.9 HTTP integration', async () => {
    const versioning = new QueryApiGwLambdaLogsStep({
      id: 'versioning',
      label: 'Versioning',
      logGroup: { account: SEND_ACCOUNTS.core, name: '/aws/lambda/versioning-test' },
      requestIdField: 'integrationRequestId',
      pathPattern: STREAM_LAMBDA_PATHS,
    });
    const result = await versioning.execute(
      context(
        [row({ status: '500', integrationRequestId: ID, path: '/delivery-progresses/v2.9/streams/test/events' })],
        () => assert.fail('Unexpected Lambda query'),
      ),
    );
    assert.equal(result.vars?.['versioning'], 'no-request-id');
  });
});
