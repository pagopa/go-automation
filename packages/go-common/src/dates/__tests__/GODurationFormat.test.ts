import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { formatDuration } from '../GODurationFormat.js';

describe('formatDuration', () => {
  it('formats each unit and their combinations in Italian, omitting zero units', () => {
    assert.equal(formatDuration(250, 'it'), '250 ms');
    assert.equal(formatDuration(45_000, 'it'), '45 s');
    assert.equal(formatDuration(900_000, 'it'), '15 min');
    assert.equal(formatDuration(150_000, 'it'), '2 min e 30 s');
    assert.equal(formatDuration(3_900_000, 'it'), '1 h e 5 min');
    assert.equal(formatDuration(90_061_000, 'it'), '1 giorno, 1 h, 1 min e 1 s');
  });

  it('never uses units above days', () => {
    assert.equal(formatDuration(7 * 86_400_000, 'it'), '7 giorni');
    assert.equal(formatDuration(365 * 86_400_000, 'it'), '365 giorni');
    assert.equal(formatDuration(7 * 86_400_000), '7 days');
  });

  it('defaults to English', () => {
    assert.equal(formatDuration(3_900_000), '1 hr, 5 min');
    assert.equal(formatDuration(150_000), '2 min, 30 sec');
  });

  it('renders zero as zero seconds in the requested locale', () => {
    assert.equal(formatDuration(0, 'it'), '0 s');
    assert.equal(formatDuration(0), '0 sec');
  });

  it('rejects negative and non-finite values', () => {
    for (const value of [-1, Number.NaN, Number.POSITIVE_INFINITY]) {
      assert.throws(() => formatDuration(value), /Invalid duration/, String(value));
    }
  });
});
