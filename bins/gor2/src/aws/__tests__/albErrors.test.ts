import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';

import { albErrors, parseAlbError } from '../albErrors.js';

const LINE =
  'https 2026-01-01T10:00:00.000000Z app/alb/1 10.0.0.1:1234 10.0.0.2:8080 0.001 29.000 0.000 504 - 100 200 ' +
  '"GET https://api.example.com:443/delivery/notifications?token=secret HTTP/1.1" "agent" ECDHE TLSv1.2 ' +
  'arn:aws:elasticloadbalancing:eu-south-1:123456789012:targetgroup/x/1 "Root=1-abc" "api.example.com" "-" 0 ' +
  '2026-01-01T09:59:31.000000Z "forward" "-" "Target.Timeout" "10.0.0.2:8080" "-" "-" "-"';

describe('albErrors', () => {
  it('keeps status, path, trace id and reason, and drops the query string', () => {
    const row = parseAlbError(LINE, 500);
    assert.ok(row);
    assert.equal(row.elbStatus, '504');
    assert.equal(row.path, '/delivery/notifications');
    assert.equal(row.traceId, 'Root=1-abc');
    assert.equal(row.errorReason, 'Target.Timeout');
    assert.equal(JSON.stringify(row).includes('secret'), false);
    assert.equal(parseAlbError(LINE.replace(' 504 ', ' 200 '), 500), undefined);
  });

  it('counts the errors of a gzip log by status', () => {
    const summary = albErrors(gzipSync(`${LINE}\n${LINE}\n`), true, 500, 1);
    assert.equal(summary.matches, 2);
    assert.deepEqual(summary.statuses, { '504': 2 });
    assert.equal(summary.rows.length, 1);
    assert.throws(() => albErrors(Buffer.from(''), false, 200, 1), /min-status/);
  });
});
