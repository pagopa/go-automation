import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import type { CodeModel } from '../../types/CodeModel.js';
import { yamlAlignment } from '../yamlAlignment.js';

const CODE: CodeModel = {
  status: 'registered',
  key: 'pn-x',
  alarmNames: ['pn-x-Alarm'],
  files: [],
  knownErrors: [
    { code: 'SEND-X-001', title: 'a' },
    { code: 'SEND-X-002', title: 'b' },
    { code: 'SEND-X-003', title: 'c' },
  ],
  resources: { logGroups: [], lambdas: [] },
};

describe('yamlAlignment', () => {
  it('finds a case that became automated, a catalog code missing in the YAML and an automated code not in the catalog', () => {
    const result = yamlAlignment(
      [
        { code: 'SEND-X-001', title: 'a' },
        { code: 'SEND-X-002', title: 'b', automated: false },
        { code: 'SEND-X-009', title: 'z' },
        { code: 'SEND-X-010', title: 'only documented', automated: false },
        { title: 'without code' },
      ],
      CODE,
    );
    assert.deepEqual(result, {
      paired: true,
      missingInYaml: ['SEND-X-003'],
      shouldBeAutomated: ['SEND-X-002'],
      automatedNotInCatalog: ['SEND-X-009'],
    });
  });

  it('wants only documented cases when the catalog has no runbook', () => {
    const absent: CodeModel = { ...CODE, status: 'absent', knownErrors: [] };
    assert.deepEqual(yamlAlignment([{ code: 'SEND-X-001', title: 'a' }], absent).automatedNotInCatalog, ['SEND-X-001']);
  });
});
