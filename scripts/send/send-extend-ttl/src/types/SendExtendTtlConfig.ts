/**
 * Script configuration interface
 * Represents all validated configuration parameters
 */
export interface SendExtendTtlConfig {
  /** File holding the request ids, one per line or as the first CSV column. */
  readonly inputFile: string;

  /** Profiles of the run: exactly one, the core account's, which is the only one that owns the table. */
  readonly awsProfiles: ReadonlyArray<string>;

  /** AWS region holding the table. */
  readonly awsRegion: string;

  /** Selection window override; when absent it is computed from today. */
  readonly expiresDays?: number;

  /** Whether the TTLs are written; off unless asked for. */
  readonly extend: boolean;

  /** Days each extension adds to the TTL already on the row. */
  readonly extensionDays: number;

  /** Treat a request id the table does not hold as a failure */
  readonly strictNotFound: boolean;

  /** Also extend shipments whose TTL has already passed. */
  readonly includeExpired: boolean;

  /** Write the new TTL without conditioning it on the one that was read */
  readonly forceUnconditional: boolean;

  /** Whether the run only previews the write: the confirmation is still asked, and no UpdateItem is sent. */
  readonly dryRun: boolean;

  /** Whether the confirmation covering every write is skipped. */
  readonly yes: boolean;

  /** Prefix of the report files. */
  readonly outputFile?: string;

  /** Table holding the shipment addresses. */
  readonly tableName: string;

  /** Partition key attribute of that table. */
  readonly tablePartitionKey: string;

  /** Sort key attribute of that table. */
  readonly tableSortKey: string;

  /** Attribute DynamoDB expires the item on. */
  readonly tableTtlAttribute: string;

  /** Profile-name fragment marking the account that owns the table. */
  readonly accountsCore: string;
}
