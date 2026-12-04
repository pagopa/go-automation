/** One row of pn-PaperAddress, projected to what the TTL work needs. */
export interface ShipmentRow {
  /** Partition key: the shipment's request id. */
  readonly requestId: string;

  /** Sort key: which address of the shipment this row holds. */
  readonly addressType: string;

  /** The row's TTL, in epoch seconds. */
  readonly ttl: number;
}
