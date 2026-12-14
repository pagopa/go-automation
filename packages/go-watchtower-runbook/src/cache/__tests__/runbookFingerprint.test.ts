import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { RUNBOOK_REGISTRY } from '@pagopa/go-runbook/inventory';

import type { CachedRunbookMeta } from '../CachedRunbookMeta.js';
import type { RunbookCacheDescriptor } from '../RunbookCacheDescriptor.js';
import { buildCacheMeta, computeFingerprint, resolveRunbookCacheDescriptor } from '../runbookFingerprint.js';

const descriptor: RunbookCacheDescriptor = {
  id: 'r',
  version: '1.0.0',
  hash: 'h0',
  occurrenceTimeWindow: { beforeMinutes: 5, afterMinutes: 5 },
  accountSelections: [],
};
const awsAccountId = '000000000000';
const awsRegion = 'eu-south-1';

function cacheMeta(
  currentDescriptor: RunbookCacheDescriptor = descriptor,
  awsProfiles: ReadonlyArray<string> = ['a'],
  firedAt: string = 'T',
  accountId: string = awsAccountId,
  region: string = awsRegion,
): CachedRunbookMeta {
  return buildCacheMeta(currentDescriptor, awsProfiles, firedAt, accountId, region);
}

describe('runbookFingerprint', () => {
  it('buildCacheMeta sorts profiles and carries the descriptor fields', () => {
    const meta = cacheMeta(descriptor, ['b', 'a'], '2026-01-01T00:00:00Z');
    assert.deepEqual([...meta.awsProfiles], ['a', 'b']);
    assert.equal(meta.runbookId, 'r');
    assert.equal(meta.runbookVersion, '1.0.0');
    assert.equal(meta.runbookHash, 'h0');
    assert.equal(meta.awsAccountId, awsAccountId);
    assert.equal(meta.awsRegion, awsRegion);
    assert.equal(meta.firedAt, '2026-01-01T00:00:00Z');
    assert.deepEqual(meta.occurrenceTimeWindow, { beforeMinutes: 5, afterMinutes: 5 });
  });

  it('computeFingerprint is deterministic and profile-order-insensitive', () => {
    const a = computeFingerprint(cacheMeta(descriptor, ['a', 'b']));
    const b = computeFingerprint(cacheMeta(descriptor, ['b', 'a']));
    assert.equal(a, b);
    assert.match(a, /^[0-9a-f]{64}$/);
  });

  it('never reuses an entry saved before configuration errors and cancellations stopped the reads', () => {
    const meta = cacheMeta();
    assert.notEqual(computeFingerprint(meta), computeFingerprint({ ...meta, fingerprintVersion: 17 }));
  });

  it('never reuses an entry saved before the observations of a detection took their earliest time', () => {
    const meta = cacheMeta();
    assert.notEqual(computeFingerprint(meta), computeFingerprint({ ...meta, fingerprintVersion: 16 }));
  });

  it('never reuses an entry saved before the trace ids took one canonical form', () => {
    const meta = cacheMeta();
    assert.notEqual(computeFingerprint(meta), computeFingerprint({ ...meta, fingerprintVersion: 15 }));
  });

  it('never reuses an entry saved before the reads carried their identifiers', () => {
    const meta = cacheMeta();
    assert.equal(meta.fingerprintVersion, 23);
    assert.equal(meta.outputSchemaVersion, '5.0.0');
    const previous = computeFingerprint({ ...meta, fingerprintVersion: 14, outputSchemaVersion: '2.0.0' });
    assert.notEqual(computeFingerprint(meta), previous);
    assert.notEqual(computeFingerprint(meta), computeFingerprint({ ...meta, fingerprintVersion: 14 }));
  });

  it('computeFingerprint changes when any fingerprint input changes', () => {
    const base = computeFingerprint(cacheMeta());
    assert.notEqual(base, computeFingerprint(cacheMeta({ ...descriptor, hash: 'h1' })));
    assert.notEqual(base, computeFingerprint(cacheMeta({ ...descriptor, version: '2.0.0' })));
    assert.notEqual(base, computeFingerprint(cacheMeta({ ...descriptor, id: 'other' })));
    assert.notEqual(
      base,
      computeFingerprint(cacheMeta({ ...descriptor, occurrenceTimeWindow: { beforeMinutes: 10, afterMinutes: 5 } })),
    );
    assert.notEqual(base, computeFingerprint(cacheMeta(descriptor, ['a', 'c'])));
    assert.notEqual(base, computeFingerprint(cacheMeta(descriptor, ['a'], 'T2')));
    assert.notEqual(base, computeFingerprint(cacheMeta(descriptor, ['a'], 'T', '123456789012')));
    assert.notEqual(base, computeFingerprint(cacheMeta(descriptor, ['a'], 'T', awsAccountId, 'eu-west-1')));
  });

  it('resolveRunbookCacheDescriptor builds a stable hash for a registered alarm', () => {
    const known = [...RUNBOOK_REGISTRY.keys()][0];
    if (known === undefined) throw new Error('expected at least one registered runbook');

    const resolved = resolveRunbookCacheDescriptor(known);
    if (resolved === undefined) throw new Error('expected a descriptor for a registered alarm');
    assert.ok(resolved.id.length > 0);
    assert.match(resolved.hash, /^[0-9a-f]{64}$/);
    assert.ok(Number.isFinite(resolved.occurrenceTimeWindow.beforeMinutes));
    assert.ok(Number.isFinite(resolved.occurrenceTimeWindow.afterMinutes));
    // Rebuilding the same runbook yields the same structural hash.
    assert.equal(resolveRunbookCacheDescriptor(known)?.hash, resolved.hash);
  });

  it('resolveRunbookCacheDescriptor returns undefined for an unregistered alarm', () => {
    assert.equal(resolveRunbookCacheDescriptor('does-not-exist-alarm'), undefined);
  });

  it('carries the whole account selections a runbook declares, and none for a runbook of bare log groups', () => {
    const logsaver = resolveRunbookCacheDescriptor('pn-logsaver-be-FailedInvocation-Alarm')?.accountSelections ?? [];
    assert.deepEqual(
      logsaver.map(({ scope, accounts }) => ({ scope, accounts })),
      [{ scope: 'occurrence-account', accounts: ['send/core', 'send/confinfo'] }],
    );
    const b2b = resolveRunbookCacheDescriptor('pn-delivery-B2B-ApiGwAlarm')?.accountSelections ?? [];
    assert.ok(b2b.length > 0 && b2b.every(({ scope }) => scope === 'environment'));
    assert.deepEqual(resolveRunbookCacheDescriptor('interop-selfcare-1.0-prod-apigw-5xx')?.accountSelections, []);
  });

  it('changes the fingerprint with every logical-account input', () => {
    const accounts = {
      binding: 'profiles',
      environment: 'prod',
      entries: [{ account: 'send/core', accountId: '000000000101' }],
      permissionSets: ['ReadOnly', 'Operations'],
      profiles: ['p1', 'p2'],
    };
    const base = computeFingerprint(buildCacheMeta(descriptor, ['p1', 'p2'], 'T', awsAccountId, awsRegion, accounts));
    for (const changed of [
      { ...accounts, binding: 'oam' },
      { ...accounts, environment: 'uat' },
      { ...accounts, entries: [{ account: 'send/core', accountId: '000000000201' }] },
      { ...accounts, permissionSets: ['Operations', 'ReadOnly'] },
      { ...accounts, profiles: ['p2', 'p1'] },
    ]) {
      assert.notEqual(
        computeFingerprint(buildCacheMeta(descriptor, ['p1', 'p2'], 'T', awsAccountId, awsRegion, changed)),
        base,
      );
    }
    assert.notEqual(computeFingerprint(cacheMeta(descriptor, ['p1', 'p2'], 'T')), base);
  });
});
