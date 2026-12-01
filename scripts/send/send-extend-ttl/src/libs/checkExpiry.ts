/**
 * Where each request id sits relative to the selection window.
 *
 * A shipment is several rows of `pn-PaperAddress` — one per address type — and
 * it is the **earliest** of their TTLs that decides, because that is the one
 * DynamoDB will act on first.
 *
 * Only the key attributes and the TTL are read back. The rest of the row is
 * KMS-encrypted recipient address data that this job has no use for, and the
 * reference pulls all of it into memory and then writes it to a file it never
 * reads again.
 */

import type { DynamoDBQueryService } from '@pagopa/go-aws/dynamodb';

import { daysUntil, ttlAsIso } from './expiryWindow.js';
import type { ShipmentRow, ShipmentTtl } from '../types/index.js';

/** Names of the attributes a row is read for. */
export interface TableShape {
  /** Table name. */
  readonly tableName: string;

  /** Partition key attribute. */
  readonly partitionKey: string;

  /** Sort key attribute. */
  readonly sortKey: string;

  /** TTL attribute. */
  readonly ttlAttribute: string;
}

/** Reads one queried item into a row, or nothing when it is not usable. */
function toRow(item: Record<string, unknown>, shape: TableShape): ShipmentRow | undefined {
  const requestId = item[shape.partitionKey];
  const addressType = item[shape.sortKey];
  const ttl = item[shape.ttlAttribute];

  // A row with no TTL cannot be extended: the reference multiplies the missing
  // value by 1000 and writes NaN into the table.
  if (typeof requestId !== 'string' || typeof addressType !== 'string') return undefined;
  if (typeof ttl !== 'number' || !Number.isFinite(ttl)) return undefined;

  return { requestId, addressType, ttl };
}

/** The verdict for a request id whose rows have been read. */
function verdict(requestId: string, rows: ReadonlyArray<ShipmentRow>, windowDays: number, now: Date): ShipmentTtl {
  if (rows.length === 0) {
    return {
      requestId,
      status: 'not-found',
      earliestTtl: undefined,
      daysRemaining: undefined,
      rows,
      detail: 'the table holds no row carrying a readable TTL for this request id',
    };
  }

  const earliestTtl = rows.reduce((earliest, row) => Math.min(earliest, row.ttl), Number.POSITIVE_INFINITY);
  const daysRemaining = daysUntil(earliestTtl, now);
  const when = ttlAsIso(earliestTtl);

  if (daysRemaining < 0) {
    return {
      requestId,
      status: 'expired',
      earliestTtl,
      daysRemaining,
      rows,
      detail: `expired on ${when}, ${String(-daysRemaining)} day(s) ago`,
    };
  }

  const status = daysRemaining <= windowDays ? 'to-extend' : 'not-due';
  return {
    requestId,
    status,
    earliestTtl,
    daysRemaining,
    rows,
    detail: `expires on ${when}, ${String(daysRemaining)} day(s) remaining`,
  };
}

/**
 * Reads every request id and places it against the window.
 *
 * @param service - Query service bound to the core account
 * @param shape - Table and attribute names
 * @param requestIds - Ids to look up, already de-duplicated
 * @param windowDays - Days ahead within which a shipment counts as due
 * @param now - The moment the run is happening
 * @returns One outcome per request id, in input order
 */
export async function checkExpiry(
  service: DynamoDBQueryService,
  shape: TableShape,
  requestIds: ReadonlyArray<string>,
  windowDays: number,
  now: Date,
): Promise<ReadonlyArray<ShipmentTtl>> {
  const results = await service.queryMultipleByPartitionKey(requestIds, {
    tableName: shape.tableName,
    keyName: shape.partitionKey,
    projection: [shape.partitionKey, shape.sortKey, shape.ttlAttribute],
  });

  return results.map((result) => {
    // A read that failed is kept apart from one that found nothing: collapsing
    // them would let a throttled query read as "this shipment is gone".
    if (result.error !== undefined) {
      return {
        requestId: result.keyValue,
        status: 'failed' as const,
        earliestTtl: undefined,
        daysRemaining: undefined,
        rows: [],
        detail: result.error.message,
      };
    }

    const rows = result.items.map((item) => toRow(item, shape)).filter((row): row is ShipmentRow => row !== undefined);

    return verdict(result.keyValue, rows, windowDays, now);
  });
}
