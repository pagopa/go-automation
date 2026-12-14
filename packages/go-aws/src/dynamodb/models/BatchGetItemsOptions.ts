/** Options for {@link AWSDynamoDBService.batchGetItems}. */
export interface BatchGetItemsOptions {
  readonly projectionExpression?: string;
  readonly expressionAttributeNames?: Record<string, string>;
  readonly maxRetries?: number;
  readonly signal?: AbortSignal;
}
