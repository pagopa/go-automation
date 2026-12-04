/**
 * Test della scrittura.
 *
 * Il comportamento che conta e' la condizione sulla TTL letta: applicata due
 * volte alla cieca, l'estensione somma due anni e nulla dopo puo' distinguere
 * quel caso da una run corretta.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { AWSDynamoDBService } from '@pagopa/go-aws/dynamodb';

import { extendTtls, planWrites } from '../libs/extendTtl.js';
import type { ShipmentTtl, TtlStatus } from '../types/index.js';

import { fakeScript, makeRow, makeShape } from './fixtures.js';

/** Un esito di check, con i campi che il test non usa gia' riempiti. */
function outcome(status: TtlStatus, rows = [makeRow('AR_ADDRESS', 1_000_000)]): ShipmentTtl {
  const earliestTtl = rows[0]?.ttl;
  return {
    requestId: rows[0]?.requestId ?? 'REQ_1',
    status,
    ...(earliestTtl !== undefined && { earliestTtl }),
    daysRemaining: 10,
    rows,
    detail: '',
  };
}

/** Un servizio DynamoDB finto che registra le compare-and-set. */
function stubService(behaviour: { readonly moved?: boolean; readonly throws?: boolean } = {}): {
  readonly service: AWSDynamoDBService;
  readonly calls: {
    table: string;
    key: Record<string, unknown>;
    attribute: string;
    expected: unknown;
    updated: unknown;
  }[];
} {
  const calls: {
    table: string;
    key: Record<string, unknown>;
    attribute: string;
    expected: unknown;
    updated: unknown;
  }[] = [];

  const service = {
    updateItemIfUnchanged: async (
      table: string,
      key: Record<string, unknown>,
      attribute: string,
      expected: unknown,
      updated: unknown,
    ): Promise<boolean> => {
      calls.push({ table, key, attribute, expected, updated });
      if (behaviour.throws === true) throw new Error('AccessDeniedException');
      return await Promise.resolve(behaviour.moved !== true);
    },
  } as unknown as AWSDynamoDBService;

  return { service, calls };
}

describe('planWrites', () => {
  it('plans every row of a shipment inside the window', () => {
    const rows = [makeRow('AR_ADDRESS', 100), makeRow('RECEIVER_ADDRESS', 200), makeRow('SENDER_ADDRES', 300)];

    assert.equal(planWrites([outcome('to-extend', rows)], 365).length, 3);
  });

  it('adds the days to each row’s own TTL, not to the earliest', () => {
    const rows = [makeRow('AR_ADDRESS', 100), makeRow('RECEIVER_ADDRESS', 200)];

    const writes = planWrites([outcome('to-extend', rows)], 1);

    assert.deepEqual(
      writes.map((write) => write.to),
      [100 + 86_400, 200 + 86_400],
    );
  });

  it('plans nothing for any verdict other than to-extend by default', () => {
    for (const status of ['not-due', 'expired', 'not-found', 'failed'] as const) {
      assert.deepEqual([...planWrites([outcome(status)], 365)], [], `${status} must not be planned`);
    }
  });

  it('leaves an expired shipment alone by default', () => {
    // Adding a year to a TTL that already passed is a decision about a
    // shipment nobody is tracking, and it is not this procedure's to make.
    // The operator opts in with --include-expired.
    assert.deepEqual([...planWrites([outcome('expired')], 365)], []);
  });

  it('plans expired shipments when --include-expired is given', () => {
    const rows = [makeRow('AR_ADDRESS', 100)];
    const writes = planWrites([outcome('expired', rows)], 365, true);
    assert.equal(writes.length, 1);
    assert.equal(writes[0]?.row.ttl, 100);
  });

  it('plans both to-extend and expired when --include-expired is given', () => {
    const rows = [makeRow('AR_ADDRESS', 100)];
    const writes = planWrites([outcome('to-extend', rows), outcome('expired', rows)], 365, true);
    assert.equal(writes.length, 2);
  });
});

describe('extendTtls', () => {
  it('conditions every write on the TTL the row was read with', async () => {
    const { service, calls } = stubService();
    const { script } = fakeScript();

    await extendTtls(script, service, makeShape(), [{ row: makeRow('AR_ADDRESS', 1_000_000), to: 2_000_000 }]);

    assert.equal(calls.length, 1);
    assert.equal(calls[0]?.attribute, 'ttl');
    assert.equal(calls[0]?.expected, 1_000_000);
    assert.equal(calls[0]?.updated, 2_000_000);
  });

  it('addresses the row by both key attributes', async () => {
    const { service, calls } = stubService();
    const { script } = fakeScript();

    await extendTtls(script, service, makeShape(), [{ row: makeRow('SENDER_ADDRES', 1), to: 2 }]);

    assert.deepEqual(calls[0]?.key, { requestId: 'REQ_1', addressType: 'SENDER_ADDRES' });
  });

  it('reports a row whose TTL had moved, instead of extending it again', async () => {
    const { service } = stubService({ moved: true });
    const { script } = fakeScript();

    const outcomes = await extendTtls(script, service, makeShape(), [
      { row: makeRow('AR_ADDRESS', 1_000_000), to: 2_000_000 },
    ]);

    assert.equal(outcomes[0]?.status, 'moved');
    assert.match(outcomes[0]?.detail ?? '', /no longer carried the TTL that was read/);
  });

  it('keeps going past a refused row and names it', async () => {
    const { service } = stubService({ throws: true });
    const { script } = fakeScript();

    const outcomes = await extendTtls(script, service, makeShape(), [
      { row: makeRow('AR_ADDRESS', 1), to: 2 },
      { row: makeRow('RECEIVER_ADDRESS', 1), to: 2 },
    ]);

    assert.equal(outcomes.length, 2);
    assert.ok(outcomes.every((entry) => entry.status === 'failed'));
    assert.match(outcomes[0]?.detail ?? '', /AccessDenied/);
  });

  it('records what each row moved from and to', async () => {
    const { service } = stubService();
    const { script } = fakeScript();

    const outcomes = await extendTtls(script, service, makeShape(), [
      { row: makeRow('AR_ADDRESS', 1_000_000), to: 2_000_000 },
    ]);

    assert.equal(outcomes[0]?.from, 1_000_000);
    assert.equal(outcomes[0]?.to, 2_000_000);
    assert.equal(outcomes[0]?.status, 'extended');
  });

  it('calls nothing for an empty plan', async () => {
    const { service, calls } = stubService();
    const { script } = fakeScript();

    assert.deepEqual([...(await extendTtls(script, service, makeShape(), []))], []);
    assert.deepEqual(calls, []);
  });
});

describe('extendTtls under --force-unconditional', () => {
  it('writes without comparing against the TTL that was read', async () => {
    const calls: string[] = [];
    const service = {
      updateItemIfUnchanged: async (): Promise<boolean> => {
        calls.push('conditional');
        return await Promise.resolve(false);
      },
      updateItem: async (): Promise<void> => {
        calls.push('unconditional');
        await Promise.resolve();
      },
    } as unknown as AWSDynamoDBService;

    const { script } = fakeScript();
    const outcomes = await extendTtls(script, service, makeShape(), planWrites([outcome('to-extend')], 365), true);

    assert.deepEqual(calls, ['unconditional']);
    assert.equal(outcomes[0]?.status, 'extended');
  });

  it('compares by default, so a second run is a reported refusal', async () => {
    const calls: string[] = [];
    const service = {
      updateItemIfUnchanged: async (): Promise<boolean> => {
        calls.push('conditional');
        return await Promise.resolve(false);
      },
    } as unknown as AWSDynamoDBService;

    const { script } = fakeScript();
    const outcomes = await extendTtls(script, service, makeShape(), planWrites([outcome('to-extend')], 365));

    assert.deepEqual(calls, ['conditional']);
    assert.equal(outcomes[0]?.status, 'moved');
  });
});
