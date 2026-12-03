/**
 * What a batched write actually managed to do.
 *
 * `unprocessed` is the point of this type. DynamoDB answers a throttled or
 * oversized `BatchWriteItem` with HTTP 200 and the rejected items listed in
 * `UnprocessedItems`, so a caller that only checks for a thrown error records
 * a half-written batch as a complete one.
 */
export interface DynamoDBBatchWriteResult {
  /** Items the table accepted. */
  readonly written: number;

  /** Items still rejected after the last retry, in the order they were given. */
  readonly unprocessed: ReadonlyArray<Record<string, unknown>>;
}
