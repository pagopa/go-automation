import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { AwsReadError } from '../AwsReadError.js';

describe('AwsReadError', () => {
  it('carries its kind and a name of its own', () => {
    const error = new AwsReadError('Denied: logs describe-log-groups', 'DENIED');
    assert.ok(error instanceof Error);
    assert.equal(error.kind, 'DENIED');
    assert.equal(error.name, 'AwsReadError');
  });
});
