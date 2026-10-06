/** One row of pn-PaperAddress, projected to what the TTL work needs. */
export interface ShipmentRow {
  /** Partition key: the shipment's request id. */
  readonly requestId: string;

  /** Sort key: which address of the shipment this row holds. */
  readonly addressType: string;

  /** The row's TTL, in epoch seconds. */
  readonly ttl: number;
}

/** What the check concluded about one request id. */
export type TtlStatus =
  /** Due inside the window: this is what an extension would act on. */
  | 'to-extend'
  /** Expires after the window, so it is not this month's work. */
  | 'not-due'
  /** The TTL has already passed. */
  | 'expired'
  /** The table holds no row for this request id. */
  | 'not-found'
  /** The table could not be read for this request id. */
  | 'failed';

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
  readonly earliestTtl: number | undefined;

  /** Whole days until that TTL; **negative** once it has passed. */
  readonly daysRemaining: number | undefined;

  /** The rows behind the verdict. */
  readonly rows: ReadonlyArray<ShipmentRow>;

  /** One line explaining the verdict. */
  readonly detail: string;
}

/** What writing one row did. */
export type ExtendStatus =
  /** The TTL was moved. */
  | 'extended'
  /** The row's TTL was not the one that was read, so nothing was written. */
  | 'moved'
  /** The write was refused. */
  | 'failed';

/** The outcome of extending one row. */
export interface ExtendOutcome {
  /** The row's request id. */
  readonly requestId: string;

  /** The row's address type. */
  readonly addressType: string;

  /** Verdict. */
  readonly status: ExtendStatus;

  /** The TTL the row carried, in epoch seconds. */
  readonly from: number;

  /** The TTL the write aimed at, in epoch seconds. */
  readonly to: number;

  /** Why it did not happen, when it did not. */
  readonly detail: string | undefined;
}
