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

import { WINDOW, fakeScript, makeRow, makeShape, ttlInDays } from './fixtures.js';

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

    assert.equal(planWrites([outcome('to-extend', rows)], 365, WINDOW).length, 3);
  });

  it('adds the days to each row’s own TTL, not to the earliest', () => {
    const rows = [makeRow('AR_ADDRESS', 100), makeRow('RECEIVER_ADDRESS', 200)];

    const writes = planWrites([outcome('to-extend', rows)], 1, WINDOW);

    assert.deepEqual(
      writes.map((write) => write.to),
      [100 + 86_400, 200 + 86_400],
    );
  });

  it('plans nothing for any verdict other than to-extend by default', () => {
    for (const status of ['not-due', 'expired', 'not-found', 'failed'] as const) {
      assert.deepEqual([...planWrites([outcome(status)], 365, WINDOW)], [], `${status} must not be planned`);
    }
  });

  it('leaves an expired shipment alone by default', () => {
    // Adding a year to a TTL that already passed is a decision about a
    // shipment nobody is tracking, and it is not this procedure's to make.
    // The operator opts in with --include-expired.
    assert.deepEqual([...planWrites([outcome('expired')], 365, WINDOW)], []);
  });

  it('plans expired shipments when --include-expired is given', () => {
    const rows = [makeRow('AR_ADDRESS', 100)];
    const writes = planWrites([outcome('expired', rows)], 365, WINDOW, true);
    assert.equal(writes.length, 1);
    assert.equal(writes[0]?.row.ttl, 100);
  });

  it('skips the rows a halfway run already extended', () => {
    // A run stopped after AR_ADDRESS: the shipment is still due because of
    // the other two, but AR_ADDRESS already carries next year's TTL.
    const rows = [
      makeRow('AR_ADDRESS', ttlInDays(375)),
      makeRow('RECEIVER_ADDRESS', ttlInDays(10)),
      makeRow('SENDER_ADDRES', ttlInDays(10)),
    ];

    const writes = planWrites([outcome('to-extend', rows)], 365, WINDOW);

    assert.deepEqual(
      writes.map((write) => write.row.addressType),
      ['RECEIVER_ADDRESS', 'SENDER_ADDRES'],
    );
  });

  it('plans a row on the last day of the window, not the day after', () => {
    const rows = [makeRow('AR_ADDRESS', ttlInDays(30)), makeRow('RECEIVER_ADDRESS', ttlInDays(31))];

    const writes = planWrites([outcome('to-extend', rows)], 365, WINDOW);

    assert.deepEqual(
      writes.map((write) => write.row.addressType),
      ['AR_ADDRESS'],
    );
  });

  it('plans both to-extend and expired when --include-expired is given', () => {
    const rows = [makeRow('AR_ADDRESS', 100)];
    const writes = planWrites([outcome('to-extend', rows), outcome('expired', rows)], 365, WINDOW, true);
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
      updateItemIfExists: async (): Promise<boolean> => {
        calls.push('unconditional');
        return await Promise.resolve(true);
      },
    } as unknown as AWSDynamoDBService;

    const { script } = fakeScript();
    const outcomes = await extendTtls(
      script,
      service,
      makeShape(),
      planWrites([outcome('to-extend')], 365, WINDOW),
      true,
    );

    assert.deepEqual(calls, ['unconditional']);
    assert.equal(outcomes[0]?.status, 'extended');
  });

  it('reports a row deleted since the check instead of recreating it', async () => {
    const service = {
      updateItemIfExists: async (): Promise<boolean> => await Promise.resolve(false),
    } as unknown as AWSDynamoDBService;

    const { script } = fakeScript();
    const outcomes = await extendTtls(
      script,
      service,
      makeShape(),
      planWrites([outcome('to-extend')], 365, WINDOW),
      true,
    );

    assert.equal(outcomes[0]?.status, 'moved');
    assert.match(outcomes[0]?.detail ?? '', /no longer exists/);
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
    const outcomes = await extendTtls(script, service, makeShape(), planWrites([outcome('to-extend')], 365, WINDOW));

    assert.deepEqual(calls, ['conditional']);
    assert.equal(outcomes[0]?.status, 'moved');
  });
});

describe('extendTtls in parallel', () => {
  /** Un piano di `count` righe di spedizioni diverse, una riga ciascuna. */
  function plan(count: number): ReturnType<typeof planWrites> {
    const outcomes = Array.from({ length: count }, (_, index) =>
      outcome('to-extend', [makeRow('AR_ADDRESS', 1_000 + index, `REQ_${String(index)}`)]),
    );
    return planWrites(outcomes, 365, WINDOW);
  }

  it('keeps the plan order even when later rows finish first', async () => {
    const service = {
      updateItemIfUnchanged: async (_table: string, key: Record<string, unknown>): Promise<boolean> => {
        // REQ_0 finishes last: the outcome must still come first.
        const delay = key['requestId'] === 'REQ_0' ? 20 : 1;
        await new Promise((resolve) => setTimeout(resolve, delay));
        return true;
      },
    } as unknown as AWSDynamoDBService;

    const { script } = fakeScript();
    const outcomes = await extendTtls(script, service, makeShape(), plan(5));

    assert.deepEqual(
      outcomes.map((entry) => entry.requestId),
      ['REQ_0', 'REQ_1', 'REQ_2', 'REQ_3', 'REQ_4'],
    );
  });

  it('never has more than five writes in flight', async () => {
    let inFlight = 0;
    let peak = 0;
    const service = {
      updateItemIfUnchanged: async (): Promise<boolean> => {
        inFlight += 1;
        peak = Math.max(peak, inFlight);
        await new Promise((resolve) => setTimeout(resolve, 1));
        inFlight -= 1;
        return true;
      },
    } as unknown as AWSDynamoDBService;

    const { script } = fakeScript();
    const outcomes = await extendTtls(script, service, makeShape(), plan(17));

    assert.equal(outcomes.length, 17);
    assert.equal(peak, 5);
  });
});
