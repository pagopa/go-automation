import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { integerValidator, oneOfValidator } from '../parameterValidators.js';

describe('integerValidator', () => {
  it('accepts integers inside inclusive bounds and rejects the ones outside', () => {
    const validate = integerValidator('--batch-size', { min: 1, max: 10 });

    assert.equal(validate(1), true);
    assert.equal(validate(10), true);
    for (const value of [0, 11]) {
      assert.equal(validate(value), `Invalid --batch-size: ${String(value)}. Must be an integer between 1 and 10.`);
    }
  });

  it('names the positive and non-negative ranges', () => {
    assert.equal(integerValidator('--limit', { min: 1 })(0), 'Invalid --limit: 0. Must be a positive integer.');
    assert.equal(integerValidator('--delay', { min: 0 })(-1), 'Invalid --delay: -1. Must be a non-negative integer.');
    assert.equal(integerValidator('--delay', { min: 0 })(0), true);
  });

  it('describes a single bound other than zero and one', () => {
    assert.equal(integerValidator('--n', { min: 5 })(4), 'Invalid --n: 4. Must be an integer of at least 5.');
    assert.equal(integerValidator('--n', { max: 5 })(6), 'Invalid --n: 6. Must be an integer of at most 5.');
  });

  it('rejects fractions and values that are not numbers, with or without bounds', () => {
    const validate = integerValidator('--n');

    assert.equal(validate(-7), true);
    assert.equal(validate(1.5), 'Invalid --n: 1.5. Must be an integer.');
    assert.equal(typeof validate('7'), 'string');
  });
});

describe('oneOfValidator', () => {
  const validate = oneOfValidator('--output-format', ['csv', 'json']);

  it('accepts the listed values', () => {
    assert.equal(validate('csv'), true);
    assert.equal(validate('json'), true);
  });

  it('rejects anything else, listing the valid values', () => {
    assert.equal(validate('xml'), 'Invalid --output-format: "xml". Valid: csv, json.');
    assert.equal(validate('CSV'), 'Invalid --output-format: "CSV". Valid: csv, json.');
    assert.equal(typeof validate(1), 'string');
  });
});
