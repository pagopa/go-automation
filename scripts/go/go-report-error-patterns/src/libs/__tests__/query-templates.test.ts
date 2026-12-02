import assert from 'node:assert/strict';
import test from 'node:test';
import type { AlarmPatternConfigFile } from '../../types/PatternTypes.js';
import { prepareAlarmConfigs } from '../alarm-config.js';
import { composeLogReadQuery, composePatternQuery, QUERY_TEMPLATES, resolveAlarmQuery } from '../query-templates.js';

const dates = {
  alarmHistoryStartDate: '2026-11-25T10:00:00Z',
  alarmHistoryEndDate: '2026-11-25T12:00:00Z',
};
const backend: AlarmPatternConfigFile = { alarmName: 'k8s-interop-be-catalog-process-errors-prod', ...dates };
const api: AlarmPatternConfigFile = {
  alarmName: 'interop-selfcare-1.0-prod-apigw-5xx',
  queryVariables: { apigwId: 'test-api' },
  ...dates,
};

test('selects the catalog templates for known Kubernetes alarms and extracts the exact pod', () => {
  assert.equal(new Set(QUERY_TEMPLATES.map(({ id }) => id)).size, QUERY_TEMPLATES.length);
  const pods = [
    'interop-be-catalog-process',
    'interop-be-m2m-gateway-v3',
    'interop-be-check-selfcare-diff',
    'interop-be-notification-config-readmodel-writer-sql',
    'interop-be-tenant-process',
    'interop-be-authorization-server-node',
    'interop-public-catalog-astro-frontend',
  ];
  for (const podApp of pods) {
    const frontend = podApp.endsWith('-frontend');
    const alarmName = `k8s-${podApp}-errors-prod${frontend ? '-public-catalog' : ''}`;
    const result = resolveAlarmQuery({ ...dates, alarmName });
    assert.equal(result.templateId, frontend ? 'interop-k8s-frontend' : 'interop-k8s-backend');
    assert.equal(result.variables['podApp'], podApp);
    assert.equal(result.variables['env'], 'prod');
    assert.equal(result.logGroup, '/aws/eks/interop-eks-cluster-prod/application');
    assert.ok(result.query.lines.includes(`filter pod_app = "${podApp}"`));
    assert.ok(result.query.lines.includes('filter ispresent(log)'));
  }
});

test('selects the API Gateway template and honors the explicit status threshold', () => {
  const automatic = resolveAlarmQuery(api);
  assert.equal(automatic.templateId, 'interop-apigw');
  assert.equal(automatic.variables['apiName'], 'selfcare-1.0');
  assert.equal(automatic.logGroup, 'amazon-apigateway-interop-access-logs-prod');
  assert.ok(automatic.query.lines.includes('filter apigwId = "test-api"'));
  assert.ok(automatic.query.lines.includes('filter status >= 500'));

  const numeric = { ...api, alarmName: 'interop-selfcare-1.0-prod-apigw-504' };
  assert.ok(resolveAlarmQuery(numeric).query.lines.includes('filter status >= 504'));
  const overridden = { ...numeric, queryVariables: { apigwId: 'test-api', statusCode: 503 } };
  assert.ok(resolveAlarmQuery(overridden).query.lines.includes('filter status >= 503'));
  assert.throws(() => resolveAlarmQuery({ ...api, queryVariables: {} }), /apigwId.*interop-apigw/);
  assert.throws(
    () => resolveAlarmQuery({ ...api, queryVariables: { apigwId: 'test-api', statusCode: '5xx' } }),
    /statusCode non valido/,
  );
});

test('resolves manual queries before explicit and automatically matched templates', () => {
  const explicit = resolveAlarmQuery({
    ...backend,
    queryTemplate: 'interop-k8s-frontend',
    queryVariables: { env: 'dev', podApp: 'custom-pod' },
  });
  assert.equal(explicit.templateId, 'interop-k8s-frontend');
  assert.equal(explicit.logGroup, '/aws/eks/interop-eks-cluster-dev/application');

  const template = resolveAlarmQuery({ ...backend, logGroup: '/logs/{{env}}', queryVariables: { env: 'test' } });
  assert.equal(template.logGroup, '/logs/test');

  const manual = resolveAlarmQuery({
    ...backend,
    queryTemplate: 'interop-k8s-frontend',
    logGroup: '/logs/{{env}}',
    queryVariables: { env: 'dev' },
    query: {
      lines: [
        '# Copy of a console query',
        '  | filter @message like /ERROR|WARN/',
        '  | filter alarm = "{{alarmName}}"',
      ],
      patternField: '`request-path`',
    },
  });
  assert.equal(manual.templateId, undefined);
  assert.equal(manual.logGroup, '/logs/dev');
  assert.deepEqual(manual.query.lines, [
    'filter @message like /ERROR|WARN/',
    'filter alarm = "k8s-interop-be-catalog-process-errors-prod"',
  ]);
  const window = { start: new Date('2026-11-25T10:00:00.000Z'), end: new Date('2026-11-25T10:05:00.000Z') };
  assert.ok(composePatternQuery(manual.query, [window]).endsWith('\n| pattern `request-path`'));
  assert.deepEqual(composeLogReadQuery(manual.query).split('\n| ').slice(-4), [
    'fields `request-path` as goPatternText',
    'filter ispresent(goPatternText)',
    'display @timestamp, goPatternText',
    'limit 10000',
  ]);
  assert.equal(
    composePatternQuery({ lines: [], patternField: '@message' }, [window]),
    'filter (toMillis(@timestamp) >= 1795600800000 and toMillis(@timestamp) < 1795601100000)\n| pattern @message',
  );
});

test('rejects unknown alarm types, invalid variables and malformed manual queries', () => {
  assert.throws(
    () => resolveAlarmQuery({ ...backend, alarmName: 'pn-delivery-B2B-ApiGwAlarm' }),
    /Nessun modello riconosciuto.*queryTemplate o query/,
  );
  assert.throws(() => resolveAlarmQuery({ ...backend, queryTemplate: 'missing' }), /Modello sconosciuto "missing"/);
  assert.throws(
    () => resolveAlarmQuery({ ...backend, queryVariables: { podApp: 'not a pod' } }),
    /Valore non valido.*podApp/,
  );
  const query = { lines: ['filter @message like /ERROR/'], patternField: '@message' };
  assert.throws(() => resolveAlarmQuery({ ...backend, query }), /logGroup obbligatorio/);
  const manual = { ...backend, logGroup: '/logs/custom' };
  assert.throws(
    () => resolveAlarmQuery({ ...manual, query: { ...query, lines: [' | PATTERN @message'] } }),
    /Comando pattern/,
  );
  assert.throws(
    () => resolveAlarmQuery({ ...manual, query: { ...query, patternField: '@message | limit 1' } }),
    /patternField non valido/,
  );
  for (const patternField of ['log.', 'a..b', '.log']) {
    assert.throws(() => resolveAlarmQuery({ ...manual, query: { ...query, patternField } }), /patternField non valido/);
  }
});

test('only strips the backend message prefix after matching the standard log format', () => {
  const source = resolveAlarmQuery(backend).query;
  assert.ok(source.lines.includes('fields coalesce(msg, log) as patternText'));
  assert.ok(source.lines.some((line) => line.includes('stream = "stderr"') && line.includes('response 5')));
  const parsers = source.lines.map((line) => /^parse (\w+) \/(.*)\/$/.exec(line)).filter((match) => match !== null);
  assert.equal(parsers.length, 3);

  function parseLog(log: string): string {
    const fields: Record<string, string> = { log };
    for (const [, name, expression] of parsers) {
      const input = name === undefined ? undefined : fields[name];
      if (input !== undefined && expression !== undefined) {
        Object.assign(fields, new RegExp(expression).exec(input)?.groups);
      }
    }
    return fields['msg'] ?? log;
  }

  assert.equal(
    parseLog('2026-11-25T13:14:15.123Z ERROR [catalog-process] - [CID=test] Failed to load catalog'),
    'Failed to load catalog',
  );
  for (const log of [
    'TypeError: Cannot read properties of undefined',
    '2026-11-25T13:14:15.123Z OTHER - [CID=test] Failed to load catalog',
    '2026-11-25T13:14:15.123Z ERROR - [CID=test] ',
  ]) {
    assert.equal(parseLog(log), log);
  }
});

test('preflight checks the whole JSON file and applies engine and profile defaults', () => {
  const items = prepareAlarmConfigs(
    [backend, { ...backend, patternEngine: 'cloudwatch', profile: 'specific', bufferSeconds: 30 }],
    ['fallback', 'specific'],
  );
  assert.deepEqual(
    items.map(({ patternEngine, resolveStaticTokens, profiles, timeWindowExtraSeconds }) => ({
      patternEngine,
      resolveStaticTokens,
      profiles,
      timeWindowExtraSeconds,
    })),
    [
      {
        patternEngine: 'drain',
        resolveStaticTokens: true,
        profiles: ['fallback', 'specific'],
        timeWindowExtraSeconds: 0,
      },
      { patternEngine: 'cloudwatch', resolveStaticTokens: false, profiles: ['specific'], timeWindowExtraSeconds: 30 },
    ],
  );
  assert.throws(
    () => prepareAlarmConfigs([backend, { ...backend, queryAwsCloudWatch: null }], ['fallback']),
    /rimuovere queryAwsCloudWatch.*lines e patternField/,
  );
  assert.throws(
    () => prepareAlarmConfigs({ ...backend, patternEngine: 'other' }, ['fallback']),
    /patternEngine non valido/,
  );
  assert.throws(() => prepareAlarmConfigs({ ...backend, query: { lines: [3] } }, ['fallback']), /query non valida/);
  assert.throws(
    () => prepareAlarmConfigs({ ...backend, profile: 'other' }, ['fallback']),
    /profilo "other".*non è tra quelli di --aws-profiles/,
  );
  assert.throws(() => prepareAlarmConfigs(backend), /specificare "--aws-profiles"/);
  assert.deepEqual(
    prepareAlarmConfigs([backend, { ...backend, profile: 'prod' }], ['prod:logs|other', 'dev']).map(
      ({ profiles }) => profiles,
    ),
    [['prod', 'dev'], ['prod']],
  );
});
