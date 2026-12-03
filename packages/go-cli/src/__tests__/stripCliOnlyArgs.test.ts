import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { GOConfigParameterType } from '@go-automation/go-script';

import { stripCliOnlyArgs } from '../stripCliOnlyArgs.js';

const parameters = [
  { name: 'yes', type: GOConfigParameterType.BOOL, description: 'approve', aliases: ['y'], cliOnly: true },
  { name: 'env', type: GOConfigParameterType.STRING, description: 'env', aliases: ['ev'] },
];

describe('stripCliOnlyArgs', () => {
  it('drops the approval flag in every spelling and keeps the rest', () => {
    const args = ['--env', 'test', '--yes', '-y', '--yes=true', '--ev', 'uat'];

    assert.deepEqual(stripCliOnlyArgs(parameters, args), ['--env', 'test', '--ev', 'uat']);
  });

  it('leaves the arguments alone when nothing is cliOnly', () => {
    assert.deepEqual(stripCliOnlyArgs([], ['--yes']), ['--yes']);
  });
});
