import type { ShipmentRow } from './ShipmentRow.js';

/** One row a run would write, with the value it would write. */
export interface PlannedWrite {
  /** The row as it was read. */
  readonly row: ShipmentRow;

  /** The TTL the write aims at, in epoch seconds. */
  readonly to: number;
}
