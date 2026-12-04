import type { ShipmentRow } from './ShipmentRow.js';
import type { TtlStatus } from './TtlStatus.js';

/** The TTL position of one request id. */
export interface ShipmentTtl {
  /** The request id as it was read from the input. */
  readonly requestId: string;

  /** Verdict. */
  readonly status: TtlStatus;

  /**
   * The earliest TTL across the shipment's rows, in epoch seconds.
   *
   * Earliest and not first: a shipment is three rows, one per address type,
   * and the one that expires soonest is the one that decides. The reference
   * means to take the minimum but compares a marshalled `{"N": "…"}` against a
   * number, which is never true, so it keeps whichever row came back first.
   */
  readonly earliestTtl?: number;

  /** Whole days until that TTL; **negative** once it has passed. */
  readonly daysRemaining?: number;

  /** The rows behind the verdict. */
  readonly rows: ReadonlyArray<ShipmentRow>;

  /** One line explaining the verdict. */
  readonly detail: string;
}
