import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { computeDrift } from '../computeDrift.js';
import type { CodeModel } from '../../types/CodeModel.js';
import type { Dossier } from '../../types/Dossier.js';

const DOSSIER: Dossier = {
  source: { kind: 'yaml', ref: 'x.yaml', title: 'x' },
  alarm: { name: 'x', environments: [] },
  resources: {
    logGroups: ['/aws/lambda/pn-A', 'arn:aws:logs:eu-south-1:123456789012:log-group:/aws/ecs/pn-x:*'],
    lambdas: ['pn-A'],
    apis: [],
    services: [],
    downstreams: [],
  },
  knownCases: [
    { code: 'C1', title: 'one', automated: true },
    { code: 'C2', title: 'two', automated: true },
    { title: 'Three' },
  ],
  changelog: [],
};

const CODE: CodeModel = {
  status: 'registered',
  key: 'x',
  alarmNames: ['x'],
  files: [],
  knownErrors: [
    { code: 'C1', title: 'one' },
    { code: 'C3', title: 'three' },
    { code: 'C4', title: 'four' },
  ],
  resources: { logGroups: ['/aws/ecs/pn-x', '/aws/lambda/pn-B'], lambdas: ['pn-B'] },
};

describe('computeDrift', () => {
  it('matches cases by code or title and resources by canonical name', () => {
    assert.deepEqual(computeDrift(DOSSIER, CODE), {
      casesOnlyInSource: ['C2'],
      casesOnlyInCode: ['C4'],
      automationMismatch: ['C2'],
      logGroupsOnlyInSource: ['/aws/lambda/pn-A'],
      logGroupsOnlyInCode: ['/aws/lambda/pn-B'],
      lambdasOnlyInSource: ['pn-A'],
      lambdasOnlyInCode: ['pn-B'],
    });
  });

  it('leaves the pairing to the agent when no source case has a code', () => {
    const uncoded: Dossier = { ...DOSSIER, knownCases: [{ title: 'Errore di rete' }, { title: 'Timeout' }] };
    const drift = computeDrift(uncoded, CODE);
    assert.deepEqual(drift.casesToPair, { source: 2, code: 3 });
    assert.deepEqual(drift.casesOnlyInSource, []);
    assert.deepEqual(drift.casesOnlyInCode, []);
    assert.deepEqual(drift.logGroupsOnlyInSource, ['/aws/lambda/pn-A']);
  });

  it('reports every case as missing when the catalog has no runbook', () => {
    const absent: CodeModel = {
      status: 'absent',
      alarmNames: [],
      files: [],
      knownErrors: [],
      resources: { logGroups: [], lambdas: [] },
    };
    const drift = computeDrift(DOSSIER, absent);
    assert.deepEqual(drift.casesOnlyInSource, ['C1', 'C2', 'Three']);
    assert.deepEqual(drift.automationMismatch, ['C1', 'C2']);
    assert.deepEqual(drift.logGroupsOnlyInSource, []);
  });
});
