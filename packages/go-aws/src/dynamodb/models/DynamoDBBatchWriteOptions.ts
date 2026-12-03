import type { DynamoDBBatchWriteRetryHandler } from './DynamoDBBatchWriteRetryHandler.js';

/** Tuning for a batched write, all of it optional. */
export interface DynamoDBBatchWriteOptions {
  /** Items per request; DynamoDB caps a `BatchWriteItem` at 25. */
  readonly batchSize?: number;

  /** How many times a batch carrying unprocessed items is re-sent. */
  readonly maxRetries?: number;

  /** Called before each retry, so a caller can report throttling as it happens. */
  readonly onRetry?: DynamoDBBatchWriteRetryHandler;

  /** Optional abort signal cancelling the whole write. */
  readonly signal?: AbortSignal;
}
