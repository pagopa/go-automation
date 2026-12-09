/** Notified before a batch is retried, with how many items are still unwritten. */
export type DynamoDBBatchWriteRetryHandler = (remaining: number, attempt: number) => void;
