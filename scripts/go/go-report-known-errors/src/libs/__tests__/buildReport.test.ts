import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { KnownErrorDescriptor, RunbookDescriptor } from '@pagopa/go-runbook/toolkits/common';

import type { WatchtowerKnownError, WatchtowerSnapshot, YamlKnownError, YamlRunbook } from '../../types/index.js';
import { buildReport } from '../buildReport.js';

const GENERATED_AT = '2026-11-28T10:00:00.000Z';

function descriptor(
  key: string,
  alarmNames: [string, ...string[]],
  ...knownErrors: KnownErrorDescriptor[]
): RunbookDescriptor {
  return {
    key,
    version: '1.0.0',
    name: key,
    description: key,
    team: 'GO',
    product: 'SEND',
    kind: 'LAMBDA',
    categories: [],
    tags: [],
    alarmNames,
    knownErrors,
    definitionDigest: 'sha256-x',
  };
}

function goError(code: string, title = 'Uno'): KnownErrorDescriptor {
  return { code, title, description: 'Primo errore', resolution: 'Nessuna azione' };
}

function yamlError(code: string, overrides: Partial<YamlKnownError> = {}): YamlKnownError {
  return {
    code,
    title: 'Uno',
    description: 'Primo errore',
    resolution: 'Nessuna azione',
    ...overrides,
  };
}

function yamlRunbook(id: string, knownErrors: YamlKnownError[], alarmNames: string[] = []): YamlRunbook {
  return {
    id,
    folderProduct: 'SEND',
    isAlarm: alarmNames.length > 0,
    alarmNames,
    knownErrors,
    hasSharedReferences: false,
  };
}

function wtError(code: string, overrides: Partial<WatchtowerKnownError> = {}): WatchtowerKnownError {
  return {
    product: 'SEND',
    code,
    name: 'Uno',
    cause: 'Primo errore',
    archived: false,
    alarmNames: ['alarm-a'],
    runbookNames: ['rb-a'],
    resolutions: [{ title: 'Uno', instructions: 'Nessuna azione' }],
    ...overrides,
  };
}

function snapshot(
  knownErrors: WatchtowerKnownError[],
  alarms: string[] = ['alarm-a'],
  runbooks: string[] = ['rb-a'],
): WatchtowerSnapshot {
  const value: WatchtowerSnapshot = {
    knownErrors,
    alarmNames: new Map([['SEND', new Set(alarms)]]),
    runbookNames: new Map([['SEND', new Set(runbooks)]]),
  };
  return value;
}

describe('buildReport', () => {
  it('counts the known errors of each source and those in all three, with nothing to report when aligned', () => {
    const report = buildReport(
      [descriptor('rb-a', ['alarm-a'], goError('SEND_LAMBDA_RA_ONE'))],
      [yamlRunbook('rb-a', [yamlError('SEND_LAMBDA_RA_ONE')])],
      snapshot([wtError('SEND_LAMBDA_RA_ONE')]),
      GENERATED_AT,
    );

    assert.equal(report.generatedAt, GENERATED_AT);
    assert.deepEqual(report.products, [
      {
        product: 'SEND',
        totals: { goRunbook: 1, yaml: 1, watchtower: 1, inAll: 1 },
        missingInYaml: [],
        missingInWatchtower: [],
        runbooksWithoutYaml: [],
        yamlWithoutRunbook: [],
        extraInYaml: [],
        extraInWatchtower: [],
        v1Count: 0,
        unclassifiedCount: 0,
        differences: [],
        linkIssues: [],
        formIssues: [],
      },
    ]);
  });

  it('finds the Watchtower resolution by its title regardless of spacing', () => {
    const [send] = buildReport(
      [descriptor('rb-a', ['alarm-a'], goError('SEND_LAMBDA_RA_ONE', 'Uno  errore'))],
      [yamlRunbook('rb-a', [yamlError('SEND_LAMBDA_RA_ONE', { title: 'Uno errore' })])],
      snapshot([
        wtError('SEND_LAMBDA_RA_ONE', {
          name: 'Uno errore',
          resolutions: [{ title: ' Uno errore ', instructions: 'Nessuna azione' }],
        }),
      ]),
      GENERATED_AT,
    ).products;

    assert.deepEqual(send?.differences, []);
  });

  it('does not let a code filed under another product in Watchtower count for its own product', () => {
    const [interop, send] = buildReport(
      [descriptor('rb-a', ['alarm-a'], goError('SEND_LAMBDA_RA_ONE'))],
      [yamlRunbook('rb-a', [yamlError('SEND_LAMBDA_RA_ONE')])],
      snapshot([wtError('SEND_LAMBDA_RA_ONE', { product: 'INTEROP', name: 'Altro' })]),
      GENERATED_AT,
    ).products;

    assert.equal(send?.product, 'SEND');
    assert.deepEqual(send?.totals, { goRunbook: 1, yaml: 1, watchtower: 0, inAll: 0 });
    assert.deepEqual(send?.missingInWatchtower, [{ code: 'SEND_LAMBDA_RA_ONE', runbook: 'rb-a' }]);
    assert.deepEqual(send?.differences, []);
    assert.equal(interop?.product, 'INTEROP');
    assert.deepEqual(interop?.extraInWatchtower, ['SEND_LAMBDA_RA_ONE']);
    assert.deepEqual(interop?.differences, []);
    assert.deepEqual(interop?.linkIssues, []);
  });

  it('compares every YAML runbook paired with the same runbook, each by its own alarm name', () => {
    const [send] = buildReport(
      [descriptor('rb-a', ['alarm-a', 'alarm-b'], goError('SEND_LAMBDA_RA_COMMON'), goError('SEND_LAMBDA_RA_ONE'))],
      [
        yamlRunbook('yaml-a', [yamlError('SEND_LAMBDA_RA_ONE')], ['alarm-a']),
        yamlRunbook('yaml-b', [yamlError('SEND_LAMBDA_RA_COMMON'), yamlError('SEND_LAMBDA_RA_ONE')], ['alarm-b']),
      ],
      snapshot([]),
      GENERATED_AT,
    ).products;

    assert.deepEqual(send?.missingInYaml, [{ code: 'SEND_LAMBDA_RA_COMMON', runbook: 'yaml-a' }]);
    assert.deepEqual(send?.runbooksWithoutYaml, []);
    assert.deepEqual(send?.yamlWithoutRunbook, []);
  });

  it('reports what is missing and what is more, pairing a YAML runbook by an alarm name', () => {
    const [send] = buildReport(
      [
        descriptor('rb-a', ['alarm-a'], goError('SEND_LAMBDA_RA_ONE'), goError('SEND_LAMBDA_RA_TWO')),
        descriptor('rb-b', ['alarm-b'], goError('SEND_LAMBDA_RB_ONE')),
      ],
      [
        yamlRunbook('yaml-a', [yamlError('SEND_LAMBDA_RA_ONE'), yamlError('SEND_LAMBDA_RA_DOC')], ['alarm-a']),
        yamlRunbook('yaml-only', [yamlError('SEND_LAMBDA_YO_DOC')]),
        yamlRunbook('yaml-alarm-only', [], ['alarm-unknown']),
        yamlRunbook('procedure', []),
      ],
      snapshot([
        wtError('SEND_LAMBDA_RA_ONE'),
        wtError('SEND_LAMBDA_RA_OLD'),
        wtError('SEND_LAMBDA_RA_DOC'),
        wtError('V1-0001'),
        wtError('V1-0002'),
        wtError('V1-DA-CLASSIFICARE'),
      ]),
      GENERATED_AT,
    ).products;

    assert.deepEqual(send?.missingInYaml, [{ code: 'SEND_LAMBDA_RA_TWO', runbook: 'yaml-a' }]);
    assert.deepEqual(send?.missingInWatchtower, [
      { code: 'SEND_LAMBDA_RA_TWO', runbook: 'rb-a' },
      { code: 'SEND_LAMBDA_RB_ONE', runbook: 'rb-b' },
    ]);
    assert.deepEqual(send?.runbooksWithoutYaml, ['rb-b']);
    assert.deepEqual(send?.yamlWithoutRunbook, ['yaml-only', 'yaml-alarm-only']);
    assert.deepEqual(send?.extraInYaml, [
      { code: 'SEND_LAMBDA_RA_DOC', runbook: 'yaml-a' },
      { code: 'SEND_LAMBDA_YO_DOC', runbook: 'yaml-only' },
    ]);
    // A code still in a YAML counts too: a code rewritten in go-runbook can stay in the YAML and in Watchtower.
    assert.deepEqual(send?.extraInWatchtower, ['SEND_LAMBDA_RA_OLD', 'SEND_LAMBDA_RA_DOC']);
    assert.equal(send?.v1Count, 2);
    assert.equal(send?.unclassifiedCount, 1);
  });

  it('reports the fields that differ, a field Watchtower does not fill and each YAML declaration of a COMMON code', () => {
    const [send] = buildReport(
      [descriptor('rb-a', ['alarm-a'], goError('SEND_LAMBDA_RA_ONE'))],
      [yamlRunbook('rb-a', [yamlError('SEND_LAMBDA_RA_ONE', { description: '  Primo\n errore ', title: undefined })])],
      snapshot([wtError('SEND_LAMBDA_RA_ONE', { name: 'Altro', resolutions: [{ title: 'Uno', instructions: null }] })]),
      GENERATED_AT,
    ).products;

    assert.deepEqual(send?.differences, [
      {
        code: 'SEND_LAMBDA_RA_ONE',
        field: 'title',
        values: [
          { source: 'goRunbook', runbook: undefined, text: 'Uno' },
          { source: 'watchtower', runbook: undefined, text: 'Altro' },
        ],
      },
      {
        code: 'SEND_LAMBDA_RA_ONE',
        field: 'resolution',
        values: [
          { source: 'goRunbook', runbook: undefined, text: 'Nessuna azione' },
          { source: 'yaml', runbook: 'rb-a', text: 'Nessuna azione' },
          { source: 'watchtower', runbook: undefined, text: '' },
        ],
      },
    ]);

    const [untitled] = buildReport(
      [],
      [yamlRunbook('yaml-u', [yamlError('SEND_LAMBDA_YU_DOC', { title: undefined })])],
      snapshot([wtError('SEND_LAMBDA_YU_DOC', { name: 'Altro titolo' })]),
      GENERATED_AT,
    ).products;
    assert.deepEqual(untitled?.differences, []);

    const common = 'SEND_LAMBDA_COMMON_LAM-TIM';
    const [withCommon] = buildReport(
      [],
      [
        yamlRunbook('yaml-a', [yamlError(common)]),
        yamlRunbook('yaml-b', [yamlError(common, { resolution: 'Riavviare' })]),
      ],
      snapshot([]),
      GENERATED_AT,
    ).products;
    assert.deepEqual(withCommon?.totals.yaml, 1);
    assert.deepEqual(withCommon?.differences, [
      {
        code: common,
        field: 'resolution',
        values: [
          { source: 'yaml', runbook: 'yaml-a', text: 'Nessuna azione' },
          { source: 'yaml', runbook: 'yaml-b', text: 'Riavviare' },
        ],
      },
    ]);
  });

  it('reports the links a known error misses or has in more, unless it is archived', () => {
    const [send] = buildReport(
      [descriptor('rb-a', ['alarm-a', 'alarm-gone'], goError('SEND_LAMBDA_RA_ONE'), goError('SEND_LAMBDA_RA_TWO'))],
      [yamlRunbook('rb-a', [yamlError('SEND_LAMBDA_RA_ONE'), yamlError('SEND_LAMBDA_RA_TWO')])],
      snapshot([
        wtError('SEND_LAMBDA_RA_ONE', { alarmNames: ['alarm-x'], runbookNames: [] }),
        wtError('SEND_LAMBDA_RA_TWO', { alarmNames: [], runbookNames: [], archived: true }),
      ]),
      GENERATED_AT,
    ).products;

    assert.deepEqual(send?.linkIssues, [
      { code: 'SEND_LAMBDA_RA_ONE', missingAlarms: ['alarm-a'], missingRunbooks: ['rb-a'], extraAlarms: ['alarm-x'] },
    ]);
  });

  it('reports codes out of form, too long or repeated, and runbooks with shared references', () => {
    const common = 'SEND_LAMBDA_COMMON_LAM-TIM';
    const { products } = buildReport(
      [],
      [
        {
          ...yamlRunbook('yaml-a', [yamlError('send-bad'), yamlError(common), yamlError('SEND_LAMBDA_YA_ONE')]),
          hasSharedReferences: true,
        },
        yamlRunbook('yaml-b', [
          yamlError(common),
          yamlError(common),
          yamlError('SEND_LAMBDA_YA_ONE'),
          yamlError(`SEND_LAMBDA_YB_${'X'.repeat(90)}`),
        ]),
      ],
      {
        knownErrors: [
          wtError('SEND_lower'),
          wtError('V1-0001'),
          wtError('V1-0001', { product: 'SEND' }),
          wtError(common),
          wtError(common, { product: 'INTEROP' }),
        ],
        alarmNames: new Map(),
        runbookNames: new Map(),
      },
      GENERATED_AT,
    );
    const send = products.find(({ product }) => product === 'SEND');

    assert.deepEqual(
      products.find(({ product }) => product === 'INTEROP')?.formIssues.map(({ code, reason }) => [code, reason]),
      [[common, 'ripetuto, anche in SEND']],
    );
    assert.deepEqual(
      send?.formIssues.map(({ source, code, runbook, reason }) => [source, code, runbook, reason.split(',')[0]]),
      [
        ['yaml', undefined, 'yaml-a', 'elenca errori noti con riferimenti comuni'],
        ['yaml', 'send-bad', 'yaml-a', 'non è nella forma <PRODOTTO>_<FAMIGLIA>_<ACRONIMO>_<ABBREVIAZIONE>'],
        ['yaml', common, 'yaml-b', 'ripetuto'],
        ['yaml', 'SEND_LAMBDA_YA_ONE', 'yaml-b', 'ripetuto'],
        ['yaml', `SEND_LAMBDA_YB_${'X'.repeat(90)}`, 'yaml-b', 'più lungo di 100 caratteri'],
        ['watchtower', 'SEND_lower', undefined, 'non è nella forma <PRODOTTO>_<FAMIGLIA>_<ACRONIMO>_<ABBREVIAZIONE>'],
      ],
    );
  });
});
