/**
 * Test dell'aritmetica delle date.
 *
 * E' la parte che oggi l'operatore fa a mente a ogni esecuzione mensile, piu'
 * il difetto del riferimento che conta davvero: `Math.abs` sulla differenza,
 * che fa riportare una TTL **gia' scaduta** come giorni *rimanenti*.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { daysInMonth, daysUntil, expiryWindowDays, extendedTtl, ttlAsIso } from '../libs/expiryWindow.js';

/** Un istante UTC, scritto come lo si legge. */
function at(iso: string): Date {
  return new Date(iso);
}

/** La TTL, in secondi epoch, dell'istante dato. */
function ttlAt(iso: string): number {
  return Math.floor(new Date(iso).getTime() / 1000);
}

describe('daysInMonth', () => {
  it('knows the ordinary lengths', () => {
    assert.equal(daysInMonth(2026, 0), 31);
    assert.equal(daysInMonth(2026, 3), 30);
  });

  it('knows February in a common year and in a leap year', () => {
    assert.equal(daysInMonth(2026, 1), 28);
    assert.equal(daysInMonth(2028, 1), 29);
  });
});

describe('expiryWindowDays', () => {
  it('applies the formula the page prescribes', () => {
    // 2026-10-06: 25 days left in October, 30 in November, plus 3.
    assert.equal(expiryWindowDays(at('2026-10-06T00:00:00Z')), 25 + 30 + 3);
  });

  it('rolls over into the next year from December', () => {
    // 2026-12-20: 11 days left in December, 31 in January, plus 3.
    assert.equal(expiryWindowDays(at('2026-12-20T00:00:00Z')), 11 + 31 + 3);
  });

  it('counts no remaining days on the last day of a month', () => {
    assert.equal(expiryWindowDays(at('2026-10-31T23:00:00Z')), 0 + 30 + 3);
  });

  it('picks up a leap February as the following month', () => {
    assert.equal(expiryWindowDays(at('2028-01-31T00:00:00Z')), 0 + 29 + 3);
  });
});

describe('daysUntil', () => {
  it('counts whole days ahead', () => {
    const now = at('2026-10-06T12:00:00Z');

    assert.equal(daysUntil(ttlAt('2026-10-16T12:00:00Z'), now), 10);
  });

  it('is negative once the TTL has passed, instead of positive', () => {
    // The reference takes Math.abs here, so this same input is reported as
    // nine days *remaining* on a line that prints a date in the past.
    const now = at('2026-10-06T12:00:00Z');

    assert.equal(daysUntil(ttlAt('2026-09-26T12:00:00Z'), now), -10);
  });

  it('does not round a partial day up into a whole one', () => {
    const now = at('2026-10-06T12:00:00Z');

    assert.equal(daysUntil(ttlAt('2026-10-07T11:00:00Z'), now), 0);
  });
});

describe('extendedTtl', () => {
  it('adds the days to the TTL the row already carries', () => {
    assert.equal(extendedTtl(1_000_000, 365), 1_000_000 + 365 * 86_400);
  });

  it('compounds when applied twice, which is why the write is conditional', () => {
    const once = extendedTtl(1_000_000, 365);

    assert.equal(extendedTtl(once, 365), 1_000_000 + 730 * 86_400);
  });
});

describe('ttlAsIso', () => {
  it('reads an epoch second back as an instant', () => {
    assert.equal(ttlAsIso(1792695542), '2026-10-22T18:59:02.000Z');
  });
});
