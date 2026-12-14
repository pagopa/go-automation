import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { ReplayBook } from '../ReplayBook.js';

const BASE = {
  occurrenceId: 'ev-1',
  method: 'query' as const,
  scope: 'occurrence',
  logGroups: [],
  query: 'q',
  start: 's',
  end: 'e',
  options: {},
};

describe('ReplayBook', () => {
  it('serves the recordings of an identity in the order they were made, then notes the read as missing', () => {
    const book = new ReplayBook(
      [
        { ...BASE, identity: 'i', result: 1 },
        { ...BASE, identity: 'i', result: 2 },
      ],
      [{ occurrenceId: 'ev-1', scope: 'occurrence', keys: ['k'] }],
    );
    assert.equal(book.take('i', 'first')?.result, 1);
    assert.equal(book.take('i', 'second')?.result, 2);
    assert.equal(book.take('i', 'third'), undefined);
    assert.deepEqual(book.missing, ['third']);
    assert.deepEqual(book.sourcesOf('occurrence'), ['k']);
    assert.deepEqual(book.sourcesOf('other'), []);
  });
});
