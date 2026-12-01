import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { positiveIntegerValidator } from '../libs/positiveIntegerValidator.js';

describe('positiveIntegerValidator', () => {
  const validate = positiveIntegerValidator('--expires-days');

  it('accepts integers of one or more', () => {
    assert.equal(validate(1), true);
    assert.equal(validate(365), true);
  });

  it('rejects zero, negatives and fractions, naming the flag', () => {
    for (const value of [0, -3, 1.5]) {
      assert.equal(validate(value), `Invalid --expires-days: ${String(value)}. Must be a positive integer.`);
    }
  });

  it('rejects values that are not numbers', () => {
    assert.equal(typeof validate('7'), 'string');
  });
});
