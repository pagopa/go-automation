import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { awsOptions } from '../awsCommands.js';

describe('awsOptions', () => {
  it('keeps the log fallbacks declared as profile:fallback', () => {
    const options = awsOptions('core-profile, other-profile:core-profile', 'eu-south-1');
    assert.deepEqual(options.profiles, ['core-profile', 'other-profile']);
    assert.deepEqual([...(options.logFallbacksByProfile ?? new Map())], [['other-profile', ['core-profile']]]);
  });

  it('declares no fallback when none is written', () => {
    assert.equal(awsOptions('core-profile', undefined).logFallbacksByProfile, undefined);
  });
});
