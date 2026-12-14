import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { compactLine, errorExcerpt } from '../compact.js';

describe('compact', () => {
  it('prints a small result as it is', () => {
    const value = { ok: true, content: 'x'.repeat(1000) };
    assert.equal(compactLine(value), JSON.stringify(value));
  });

  it('keeps a large result within 4 KB', () => {
    const value = {
      ok: true,
      items: Array.from({ length: 500 }, (_, index) => `item-${String(index)}-${'y'.repeat(200)}`),
    };
    const line = compactLine(value);
    assert.ok(Buffer.byteLength(line) <= 4096);
    assert.equal((JSON.parse(line) as { ok: boolean }).ok, true);
  });

  it('cuts long error messages', () => {
    assert.ok(errorExcerpt(new Error('e'.repeat(5000))).length < 700);
  });
});
