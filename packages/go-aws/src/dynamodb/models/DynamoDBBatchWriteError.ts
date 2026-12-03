/**
 * A batched write that threw part-way.
 *
 * Carries what the earlier batches already did, because the batches that
 * landed stay landed: reporting the whole write as failed would tell an
 * operator to redo items that are already in the table.
 */
export class DynamoDBBatchWriteError extends Error {
  /** Items the table accepted before the failure. */
  readonly written: number;

  /** Items DynamoDB rejected, after their retries, in batches that completed. */
  readonly unprocessed: ReadonlyArray<Record<string, unknown>>;

  /** Items of the failing batch and every later one, whose outcome is not confirmed. */
  readonly unconfirmed: ReadonlyArray<Record<string, unknown>>;

  constructor(
    message: string,
    partial: Pick<DynamoDBBatchWriteError, 'written' | 'unprocessed' | 'unconfirmed'>,
    cause: unknown,
  ) {
    super(message, { cause });
    this.name = 'DynamoDBBatchWriteError';
    this.written = partial.written;
    this.unprocessed = partial.unprocessed;
    this.unconfirmed = partial.unconfirmed;
  }
}
