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
