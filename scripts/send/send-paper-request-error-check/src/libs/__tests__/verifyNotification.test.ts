import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { isNotificationExcluded } from '../verifyNotification.js';

const THRESHOLD = '2026-08-01T00:00:00.000Z';
const OLD = '2026-05-01T10:00:00.000Z';
const RECENT = '2026-11-01T10:00:00.000Z';

describe('isNotificationExcluded', () => {
  it('non esclude una notifica senza timeline', () => {
    assert.deepEqual(isNotificationExcluded(undefined, THRESHOLD), { excluded: false });
    assert.deepEqual(isNotificationExcluded([], THRESHOLD), { excluded: false });
  });

  it('esclude una notifica annullata, qualunque sia la data', () => {
    assert.deepEqual(isNotificationExcluded([{ category: 'NOTIFICATION_CANCELLED', timestamp: RECENT }], THRESHOLD), {
      excluded: true,
      reason: 'CANCELLED',
      eventTimestamp: RECENT,
    });
  });

  it("omette eventTimestamp quando l'evento non ha data", () => {
    assert.deepEqual(isNotificationExcluded([{ category: 'NOTIFICATION_CANCELLED' }], THRESHOLD), {
      excluded: true,
      reason: 'CANCELLED',
    });
  });

  it('esclude una notifica visualizzata oltre la soglia', () => {
    const result = isNotificationExcluded([{ category: 'NOTIFICATION_VIEWED', timestamp: OLD }], THRESHOLD);
    assert.equal(result.reason, 'VIEWED_OVER_120D');
  });

  it('esclude una notifica visualizzata di recente senza invio analogico', () => {
    const result = isNotificationExcluded([{ category: 'NOTIFICATION_VIEWED', timestamp: RECENT }], THRESHOLD);
    assert.equal(result.reason, 'VIEWED_WITHOUT_ANALOG');
  });

  it('mantiene una notifica visualizzata di recente con invio analogico', () => {
    const timeline = [
      { category: 'SEND_ANALOG_DOMICILE', timestamp: RECENT },
      { category: 'NOTIFICATION_VIEWED', timestamp: RECENT },
    ];
    assert.deepEqual(isNotificationExcluded(timeline, THRESHOLD), { excluded: false });
  });

  it('esclude solo i perfezionamenti oltre la soglia', () => {
    assert.equal(
      isNotificationExcluded([{ category: 'REFINEMENT', timestamp: OLD }], THRESHOLD).reason,
      'REFINEMENT_OVER_120D',
    );
    assert.deepEqual(isNotificationExcluded([{ category: 'REFINEMENT', timestamp: RECENT }], THRESHOLD), {
      excluded: false,
    });
  });
});
