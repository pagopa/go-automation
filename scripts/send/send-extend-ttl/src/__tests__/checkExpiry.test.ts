/**
 * Test della collocazione rispetto alla finestra.
 *
 * Il test che conta e' quello sulla TTL **piu' vicina**: il riferimento
 * intende prendere il minimo fra le righe di una spedizione ma confronta un
 * `{"N": "..."}` marshallato con un numero, cosa mai vera, quindi tiene
 * qualunque riga sia tornata per prima.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { DynamoDBQueryService } from '@pagopa/go-aws/dynamodb';

import { checkExpiry } from '../libs/checkExpiry.js';
import type { ShipmentTtl } from '../types/index.js';

import { makeShape } from './fixtures.js';

const NOW = new Date('2026-10-06T12:00:00Z');

/** La TTL, in secondi epoch, dell'istante dato. */
function ttlAt(iso: string): number {
  return Math.floor(new Date(iso).getTime() / 1000);
}

/** Un servizio di query che risponde con righe fisse, o con un errore. */
function stubService(byKey: Record<string, ReadonlyArray<Record<string, unknown>> | Error>): DynamoDBQueryService {
  return {
    queryMultipleByPartitionKey: async (keys: ReadonlyArray<string>): Promise<ReadonlyArray<unknown>> =>
      await Promise.resolve(
        keys.map((key) => {
          const answer = byKey[key] ?? [];
          return answer instanceof Error
            ? { keyValue: key, fullKey: key, items: [], count: 0, error: answer }
            : { keyValue: key, fullKey: key, items: answer, count: answer.length };
        }),
      ),
  } as unknown as DynamoDBQueryService;
}

/** Una riga nella forma che la query restituisce (gia' deserializzata). */
function item(addressType: string, ttlIso: string, requestId = 'REQ_1'): Record<string, unknown> {
  return { requestId, addressType, ttl: ttlAt(ttlIso) };
}

/** Esegue il check su un id solo. */
async function check(rows: ReadonlyArray<Record<string, unknown>> | Error, windowDays = 58): Promise<ShipmentTtl> {
  const outcomes = await checkExpiry(stubService({ REQ_1: rows }), makeShape(), ['REQ_1'], windowDays, NOW);
  const outcome = outcomes[0];
  assert.ok(outcome !== undefined);
  return outcome;
}

describe('earliest TTL across the shipment rows', () => {
  it('takes the earliest, not whichever row came back first', async () => {
    const outcome = await check([
      item('AR_ADDRESS', '2027-06-01T00:00:00Z'),
      item('RECEIVER_ADDRESS', '2026-10-20T00:00:00Z'),
      item('SENDER_ADDRES', '2027-01-01T00:00:00Z'),
    ]);

    assert.equal(outcome.earliestTtl, ttlAt('2026-10-20T00:00:00Z'));
    assert.equal(outcome.status, 'to-extend');
  });

  it('would have answered differently on the first row alone', async () => {
    // Guards the defect directly: the first row is far outside the window, so
    // keeping it would file this shipment as not due.
    const outcome = await check([
      item('AR_ADDRESS', '2027-06-01T00:00:00Z'),
      item('RECEIVER_ADDRESS', '2026-10-20T00:00:00Z'),
    ]);

    assert.notEqual(outcome.status, 'not-due');
  });

  it('keeps every row, because the write touches all of them', async () => {
    const outcome = await check([
      item('AR_ADDRESS', '2026-10-20T00:00:00Z'),
      item('RECEIVER_ADDRESS', '2026-10-20T00:00:00Z'),
      item('SENDER_ADDRES', '2026-10-20T00:00:00Z'),
    ]);

    assert.equal(outcome.rows.length, 3);
  });
});

describe('placement against the window', () => {
  it('selects a shipment expiring inside it', async () => {
    assert.equal((await check([item('AR_ADDRESS', '2026-11-01T00:00:00Z')])).status, 'to-extend');
  });

  it('leaves out one expiring after it', async () => {
    assert.equal((await check([item('AR_ADDRESS', '2027-06-01T00:00:00Z')])).status, 'not-due');
  });

  it('includes the last day of the window', async () => {
    const outcome = await check([item('AR_ADDRESS', '2026-10-16T12:00:00Z')], 10);

    assert.equal(outcome.daysRemaining, 10);
    assert.equal(outcome.status, 'to-extend');
  });

  it('excludes the first day past the window', async () => {
    assert.equal((await check([item('AR_ADDRESS', '2026-10-17T12:00:00Z')], 10)).status, 'not-due');
  });

  it('calls an already-passed TTL expired, and says how long ago', async () => {
    const outcome = await check([item('AR_ADDRESS', '2026-09-26T12:00:00Z')]);

    assert.equal(outcome.status, 'expired');
    assert.equal(outcome.daysRemaining, -10);
    assert.match(outcome.detail, /expired on 2026-09-26.*10 day\(s\) ago/);
  });
});

describe('rows that cannot be used', () => {
  it('reports a request id the table does not hold', async () => {
    const outcome = await check([]);

    assert.equal(outcome.status, 'not-found');
    assert.equal(outcome.earliestTtl, undefined);
  });

  it('ignores a row with no TTL instead of deriving NaN from it', async () => {
    // The reference multiplies the missing value by 1000 and writes NaN.
    const outcome = await check([{ requestId: 'REQ_1', addressType: 'AR_ADDRESS' }]);

    assert.equal(outcome.status, 'not-found');
    assert.deepEqual([...outcome.rows], []);
  });

  it('keeps the usable rows of a shipment that has one bad one', async () => {
    const outcome = await check([
      { requestId: 'REQ_1', addressType: 'AR_ADDRESS' },
      item('RECEIVER_ADDRESS', '2026-11-01T00:00:00Z'),
    ]);

    assert.equal(outcome.rows.length, 1);
    assert.equal(outcome.status, 'to-extend');
  });

  it('keeps a failed read apart from an empty one', async () => {
    // Collapsing them would let a throttled query read as a shipment that is
    // gone, which is the opposite of an answer.
    const outcome = await check(new Error('ProvisionedThroughputExceeded'));

    assert.equal(outcome.status, 'failed');
    assert.match(outcome.detail, /ProvisionedThroughputExceeded/);
  });
});

describe('what is read back', () => {
  it('projects only the keys and the TTL, never the encrypted address', async () => {
    const seen: { keys: ReadonlyArray<string>; options: Record<string, unknown> }[] = [];
    const service = {
      queryMultipleByPartitionKey: async (
        keys: ReadonlyArray<string>,
        options: Record<string, unknown>,
      ): Promise<ReadonlyArray<unknown>> => {
        seen.push({ keys, options });
        return await Promise.resolve(keys.map((key) => ({ keyValue: key, fullKey: key, items: [], count: 0 })));
      },
    } as unknown as DynamoDBQueryService;

    await checkExpiry(service, makeShape(), ['REQ_1'], 58, NOW);

    assert.deepEqual(seen[0]?.options['projection'], ['requestId', 'addressType', 'ttl']);
  });
});
