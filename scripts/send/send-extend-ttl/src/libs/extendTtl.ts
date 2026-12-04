/**
 * The write.
 *
 * Every row is written with a condition on the TTL it was read with. That is
 * the whole difference from the reference, and it matters because the new TTL
 * is derived from the old one: a blind `SET` applied twice adds two years, and
 * nothing afterwards can tell that apart from one correct run. With the
 * condition, the second attempt is refused and reported as `moved`.
 *
 * Nothing is deleted and no row is created: only the TTL attribute of rows the
 * check already found is touched.
 */

import type { AWSDynamoDBService } from '@pagopa/go-aws/dynamodb';
import { getErrorMessage } from '@pagopa/go-common/errors';
import type { GOScript } from '@go-automation/go-script';

import { extendedTtl } from './expiryWindow.js';
import type { TableShape } from './checkExpiry.js';
import type { ExtendOutcome, ShipmentRow, ShipmentTtl } from '../types/index.js';

/** One row a run would write, with the value it would write. */
export interface PlannedWrite {
  /** The row as it was read. */
  readonly row: ShipmentRow;

  /** The TTL the write aims at, in epoch seconds. */
  readonly to: number;
}

/**
 * The rows an extension would touch.
 *
 * Only `to-extend` is planned by default. An expired shipment is deliberately
 * left out: adding a year to a TTL that already passed is a decision about a
 * shipment nobody is tracking any more, and it is not this procedure's to make.
 * `includeExpired` is the opt-in for the operator who has made that decision.
 *
 * @param outcomes - What the check concluded
 * @param days - Days each extension adds
 * @param includeExpired - Also plan writes for shipments whose TTL already passed
 * @returns One planned write per row, in check order
 */
export function planWrites(
  outcomes: ReadonlyArray<ShipmentTtl>,
  days: number,
  includeExpired = false,
): ReadonlyArray<PlannedWrite> {
  const eligible: ReadonlyArray<string> = includeExpired ? ['to-extend', 'expired'] : ['to-extend'];
  return outcomes
    .filter((outcome) => eligible.includes(outcome.status))
    .flatMap((outcome) => outcome.rows.map((row) => ({ row, to: extendedTtl(row.ttl, days) })));
}

/**
 * Writes the planned TTLs, one row at a time.
 *
 * @param script - The GOScript instance, for progress
 * @param service - DynamoDB service bound to the core account
 * @param shape - Table and attribute names
 * @param writes - The rows to touch
 * @param unconditional - Write without comparing against the TTL that was read
 * @returns What happened to each row
 */
export async function extendTtls(
  script: GOScript,
  service: AWSDynamoDBService,
  shape: TableShape,
  writes: ReadonlyArray<PlannedWrite>,
  unconditional = false,
): Promise<ReadonlyArray<ExtendOutcome>> {
  const outcomes: ExtendOutcome[] = [];

  for (const [index, write] of writes.entries()) {
    const key = {
      [shape.partitionKey]: write.row.requestId,
      [shape.sortKey]: write.row.addressType,
    };

    try {
      const written = await writeOne(service, shape, key, write, unconditional);

      outcomes.push({
        requestId: write.row.requestId,
        addressType: write.row.addressType,
        status: written ? 'extended' : 'moved',
        from: write.row.ttl,
        to: write.to,
        detail: written ? undefined : 'the row no longer carried the TTL that was read; nothing was written',
      });
    } catch (error: unknown) {
      // Kept per row: a refused write on one address type says nothing about
      // the next, and stopping would leave the shipment half extended with no
      // record of where it stopped.
      outcomes.push({
        requestId: write.row.requestId,
        addressType: write.row.addressType,
        status: 'failed',
        from: write.row.ttl,
        to: write.to,
        detail: getErrorMessage(error),
      });
    }

    if ((index + 1) % 50 === 0) {
      script.logger.info(`Extended ${String(index + 1)} of ${String(writes.length)} row(s)`);
    }
  }

  return outcomes;
}

/**
 * Writes one row, with or without the compare-and-set.
 *
 * The condition is what makes a second run a reported refusal instead of a
 * second year added on top of the first, so it is the default and taking it
 * off is a deliberate `--force-unconditional`. There are rows it cannot cover
 * — one whose TTL moved for an unrelated reason between the check and the
 * write — and that judgement belongs to the operator.
 *
 * @param service - DynamoDB service bound to the core account
 * @param shape - Table and attribute names
 * @param key - Full item key
 * @param write - The row and the value to set
 * @param unconditional - Write without comparing against the TTL that was read
 * @returns Whether the write happened
 */
async function writeOne(
  service: AWSDynamoDBService,
  shape: TableShape,
  key: Record<string, unknown>,
  write: PlannedWrite,
  unconditional: boolean,
): Promise<boolean> {
  if (!unconditional) {
    return await service.updateItemIfUnchanged(shape.tableName, key, shape.ttlAttribute, write.row.ttl, write.to);
  }

  await service.updateItem(
    shape.tableName,
    key,
    'SET #a = :updated',
    { ':updated': write.to },
    { '#a': shape.ttlAttribute },
  );

  return true;
}
