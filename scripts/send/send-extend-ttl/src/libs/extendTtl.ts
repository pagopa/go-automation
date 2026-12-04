/**
 * The write.
 *
 * Every row is written with a condition on the TTL it was read with, because
 * the new TTL is derived from the old one: a blind `SET` applied twice adds two years, and
 * nothing afterwards can tell that apart from one correct run. With the
 * condition, the second attempt is refused and reported as `moved`.
 *
 * Nothing is deleted and no row is created: only the TTL attribute of rows the
 * check already found is touched.
 */

import type { AWSDynamoDBService } from '@pagopa/go-aws/dynamodb';
import { GOConcurrencyPool } from '@pagopa/go-common/concurrency';
import { getErrorMessage } from '@pagopa/go-common/errors';
import type { GOScript } from '@go-automation/go-script';

import { daysUntil, extendedTtl } from './expiryWindow.js';
import type { ExtendOutcome, PlannedWrite, SelectionWindow, ShipmentTtl, TableShape } from '../types/index.js';

/**
 * The rows an extension would touch.
 *
 * Only `to-extend` is planned by default. An expired shipment is deliberately
 * left out: adding a year to a TTL that already passed is a decision about a
 * shipment nobody is tracking any more, and it is not this procedure's to make.
 * `includeExpired` is the opt-in for the operator who has made that decision.
 *
 * Within a planned shipment, only the rows whose own TTL falls inside the
 * window are written. After a run that stopped halfway, the rows it already
 * extended sit a year out and the rerun leaves them alone, instead of adding a
 * second year that the compare-and-set would not catch.
 *
 * @param outcomes - What the check concluded
 * @param days - Days each extension adds
 * @param window - The window the check selected on
 * @param includeExpired - Also plan writes for shipments whose TTL already passed
 * @returns One planned write per row, in check order
 */
export function planWrites(
  outcomes: ReadonlyArray<ShipmentTtl>,
  days: number,
  window: SelectionWindow,
  includeExpired = false,
): ReadonlyArray<PlannedWrite> {
  const eligible: ReadonlyArray<string> = includeExpired ? ['to-extend', 'expired'] : ['to-extend'];
  return outcomes
    .filter((outcome) => eligible.includes(outcome.status))
    .flatMap((outcome) =>
      outcome.rows
        .filter((row) => daysUntil(row.ttl, window.now) <= window.days)
        .map((row) => ({ row, to: extendedTtl(row.ttl, days) })),
    );
}

/** In-flight writes, kept low: the table copies every write to a Kinesis CDC stream shared with other tables. */
const WRITE_CONCURRENCY = 5;

/** Progress is logged about this many times over a run, whatever its size. */
const PROGRESS_REPORTS = 20;

/** Fewest rows between two progress lines, so a small run is not logged row by row. */
const MIN_PROGRESS_STEP = 50;

/**
 * Writes the planned TTLs, {@link WRITE_CONCURRENCY} rows at a time.
 *
 * Rows are independent items with distinct keys, so writing them in parallel
 * changes nothing about the compare-and-set on each of them.
 *
 * @param script - The GOScript instance, for progress
 * @param service - DynamoDB service bound to the core account
 * @param shape - Table and attribute names
 * @param writes - The rows to touch
 * @param unconditional - Write without comparing against the TTL that was read
 * @returns What happened to each row, in the order of `writes`
 */
export async function extendTtls(
  script: GOScript,
  service: AWSDynamoDBService,
  shape: TableShape,
  writes: ReadonlyArray<PlannedWrite>,
  unconditional = false,
): Promise<ReadonlyArray<ExtendOutcome>> {
  const outcomes: ExtendOutcome[] = [];
  const progressStep = Math.max(MIN_PROGRESS_STEP, Math.ceil(writes.length / PROGRESS_REPORTS));
  let done = 0;

  await new GOConcurrencyPool(WRITE_CONCURRENCY).runEach(writes, async (write, index) => {
    // Slotted by index: writes complete out of order, the report keeps the plan's.
    outcomes[index] = await extendOne(service, shape, write, unconditional);

    done += 1;
    if (done % progressStep === 0) {
      script.logger.info(`Extended ${String(done)} of ${String(writes.length)} row(s)`);
    }
  });

  return outcomes;
}

/**
 * Writes one row and says what happened, never throwing.
 *
 * @param service - DynamoDB service bound to the core account
 * @param shape - Table and attribute names
 * @param write - The row and the value to set
 * @param unconditional - Write without comparing against the TTL that was read
 * @returns The row's outcome
 */
async function extendOne(
  service: AWSDynamoDBService,
  shape: TableShape,
  write: PlannedWrite,
  unconditional: boolean,
): Promise<ExtendOutcome> {
  const key = {
    [shape.partitionKey]: write.row.requestId,
    [shape.sortKey]: write.row.addressType,
  };
  const base = {
    requestId: write.row.requestId,
    addressType: write.row.addressType,
    from: write.row.ttl,
    to: write.to,
  };

  try {
    if (await writeOne(service, shape, key, write, unconditional)) return { ...base, status: 'extended' };

    const detail = unconditional
      ? 'the row no longer exists; nothing was written'
      : 'the row no longer carried the TTL that was read; nothing was written';
    return { ...base, status: 'moved', detail };
  } catch (error: unknown) {
    // Kept per row: a refused write on one address type says nothing about
    // the next, and stopping would leave the shipment half extended with no
    // record of where it stopped.
    return { ...base, status: 'failed', detail: getErrorMessage(error) };
  }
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

  // Still conditioned on the row existing: a row the TTL deleted since the
  // check must not come back as a key and a TTL alone.
  return await service.updateItemIfExists(shape.tableName, key, shape.ttlAttribute, write.to);
}
