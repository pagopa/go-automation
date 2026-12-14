import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { notReplayableReason, replaySucceeded } from '../replayVerdicts.js';
import type { RecordedOccurrence } from '../../types/RecordedOccurrence.js';

function occurrence(id: string, status: string): RecordedOccurrence {
  // Safe: the verdicts read only the event id and the recorded status.
  return { alarmName: 'a', event: { id }, row: { runbook: { status } } } as unknown as RecordedOccurrence;
}

describe('replay verdicts', () => {
  it('asks to record again a SEND occurrence recorded without accounts', () => {
    assert.match(notReplayableReason(occurrence('e1', 'HIT'), new Set(['e1']), true) ?? '', /run rta again/);
    assert.strictEqual(notReplayableReason(occurrence('e1', 'HIT'), new Set(['e1']), false), undefined);
  });

  it('cannot replay an occurrence that failed before its first read', () => {
    assert.match(notReplayableReason(occurrence('e2', 'EXECUTION-ERROR'), new Set(), false) ?? '', /first read/);
  });

  it('fails a replay without a verdict or with evidence left unavailable, not one with a saturated read', () => {
    assert.strictEqual(replaySucceeded({ v1: 'HIT' }), true);
    assert.strictEqual(replaySucceeded({ v1: 'MISS' }), true);
    assert.strictEqual(replaySucceeded({ v1: 'EXECUTION-ERROR' }), false);
    assert.strictEqual(replaySucceeded({ v1: 'NO-EVIDENCE' }), false);
    assert.strictEqual(replaySucceeded({ v1: 'HIT', incompleteSources: { unavailable: 1 } }), false);
    assert.strictEqual(replaySucceeded({ v1: 'HIT', incompleteSources: { saturated: 1 } }), true);
  });
});
