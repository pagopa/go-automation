import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { queryCompleteness, queryWindow } from '../logsQuery.js';

describe('logsQuery', () => {
  it('flags a result at the declared limit, a non-aggregating partial result and unread pages', () => {
    assert.equal(queryCompleteness('fields @message | limit 100', 100, 500, false).potentiallyTruncated, true);
    assert.equal(queryCompleteness('fields @message', 10, 50, false).potentiallyTruncated, true);
    assert.equal(queryCompleteness('stats count(*) by bin(5m)', 3, 900, false).potentiallyTruncated, false);
    assert.equal(queryCompleteness('fields @message', 10, 10, true).potentiallyTruncated, true);
  });

  it('says that an empty result proves nothing', () => {
    assert.match(queryCompleteness('fields @message', 0, 0, false).warning ?? '', /does not prove/);
  });

  it('refuses an invalid or empty window', () => {
    assert.throws(() => queryWindow('2026-01-02T00:00:00Z', '2026-01-01T00:00:00Z'), /start before end/);
    assert.throws(() => queryWindow(undefined, '2026-01-01T00:00:00Z'), /ISO/);
    assert.equal(
      queryWindow('2026-01-01T00:00:00Z', '2026-01-01T01:00:00Z').end.toISOString(),
      '2026-01-01T01:00:00.000Z',
    );
  });
});
