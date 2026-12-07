import { setTimeout as delay } from 'node:timers/promises';
import type {
  AttributeValue,
  BatchGetItemCommandInput,
  DynamoDBClient,
  KeysAndAttributes,
  QueryCommandInput,
} from '@aws-sdk/client-dynamodb';
import {
  BatchGetItemCommand,
  GetItemCommand,
  PutItemCommand,
  QueryCommand,
  UpdateItemCommand,
} from '@aws-sdk/client-dynamodb';
import { marshall, unmarshall } from '@aws-sdk/util-dynamodb';

/** Default maximum number of items returned by a query to prevent unbounded memory growth. */
const DEFAULT_MAX_ITEMS = 10_000;

/** AWS DynamoDB BatchGetItem limit per request. */
const BATCH_GET_MAX_KEYS = 100;

/** Default maximum retries for UnprocessedKeys in BatchGetItem. */
const DEFAULT_BATCH_GET_MAX_RETRIES = 5;

/** Options for {@link AWSDynamoDBService.batchGetItems}. */
export interface BatchGetItemsOptions {
  readonly projectionExpression?: string;
  readonly expressionAttributeNames?: Record<string, string>;
  readonly maxRetries?: number;
  readonly signal?: AbortSignal;
}

/**
 * DynamoDB service wrapper for generic query, get, update and put operations.
 *
 * This complements {@link DynamoDBQueryService}, which focuses on partition-key
 * batch queries with prefix/suffix support.
 */
export class AWSDynamoDBService {
  constructor(private readonly client: DynamoDBClient) {}

  /**
   * Queries a DynamoDB table with automatic pagination.
   * Stops after `maxItems` to prevent unbounded memory growth on large result sets.
   *
   * @param tableName - Table name
   * @param keyConditionExpression - Key condition expression
   * @param expressionAttributeValues - Expression attribute values
   * @param expressionAttributeNames - Optional expression attribute names
   * @param maxItems - Maximum items to return
   * @param signal - Optional abort signal to cancel the query
   * @returns Unmarshalled items
   */
  async query(
    tableName: string,
    keyConditionExpression: string,
    expressionAttributeValues: Record<string, AttributeValue>,
    expressionAttributeNames?: Record<string, string>,
    maxItems: number = DEFAULT_MAX_ITEMS,
    signal?: AbortSignal,
  ): Promise<ReadonlyArray<Record<string, unknown>>> {
    const items: Record<string, unknown>[] = [];
    let exclusiveStartKey: Record<string, AttributeValue> | undefined;
    do {
      const input: QueryCommandInput = {
        TableName: tableName,
        KeyConditionExpression: keyConditionExpression,
        ExpressionAttributeValues: expressionAttributeValues,
        ExclusiveStartKey: exclusiveStartKey,
      };

      if (expressionAttributeNames !== undefined) {
        input.ExpressionAttributeNames = expressionAttributeNames;
      }

      const response = await this.client.send(
        new QueryCommand(input),
        ...(signal !== undefined ? [{ abortSignal: signal }] : []),
      );

      if (response.Items) {
        for (const item of response.Items) {
          items.push(unmarshall(item));
        }
      }

      exclusiveStartKey = response.LastEvaluatedKey;
    } while (exclusiveStartKey !== undefined && items.length < maxItems);

    return items;
  }

  /**
   * Gets a single item from DynamoDB.
   *
   * @param tableName - Table name
   * @param key - Item key as a plain object
   * @param signal - Optional abort signal to cancel the request
   * @returns The unmarshalled item, or undefined if not found
   */
  async getItem(
    tableName: string,
    key: Record<string, unknown>,
    signal?: AbortSignal,
  ): Promise<Record<string, unknown> | undefined> {
    const response = await this.client.send(
      new GetItemCommand({
        TableName: tableName,
        Key: marshall(key),
      }),
      ...(signal !== undefined ? [{ abortSignal: signal }] : []),
    );

    if (response.Item === undefined) {
      return undefined;
    }

    return unmarshall(response.Item);
  }

  /**
   * Updates an item in DynamoDB.
   *
   * @param tableName - Table name
   * @param key - Item key as a plain object
   * @param updateExpression - Update expression
   * @param expressionAttributeValues - Expression attribute values as plain objects
   * @param expressionAttributeNames - Optional expression attribute names
   * @param signal - Optional abort signal to cancel the request
   */
  async updateItem(
    tableName: string,
    key: Record<string, unknown>,
    updateExpression: string,
    expressionAttributeValues: Record<string, unknown>,
    expressionAttributeNames?: Record<string, string>,
    signal?: AbortSignal,
  ): Promise<void> {
    await this.client.send(
      new UpdateItemCommand({
        TableName: tableName,
        Key: marshall(key),
        UpdateExpression: updateExpression,
        ExpressionAttributeValues: marshall(expressionAttributeValues),
        ExpressionAttributeNames: expressionAttributeNames,
      }),
      ...(signal !== undefined ? [{ abortSignal: signal }] : []),
    );
  }

  /**
   * Puts an item into DynamoDB.
   *
   * @param tableName - Table name
   * @param item - Item to put as a plain object
   * @param signal - Optional abort signal to cancel the request
   */
  async putItem(tableName: string, item: Record<string, unknown>, signal?: AbortSignal): Promise<void> {
    await this.client.send(
      new PutItemCommand({
        TableName: tableName,
        Item: marshall(item),
      }),
      ...(signal !== undefined ? [{ abortSignal: signal }] : []),
    );
  }

  /**
   * Gets multiple items from DynamoDB in batches of up to 100 keys,
   * automatically retrying UnprocessedKeys with exponential backoff.
   *
   * @param tableName - Table name
   * @param keys - Item keys as plain objects
   * @param options - Optional projection, retry, and abort signal options
   * @returns Unmarshalled items found in DynamoDB
   */
  async batchGetItems(
    tableName: string,
    keys: ReadonlyArray<Record<string, unknown>>,
    options: BatchGetItemsOptions = {},
  ): Promise<ReadonlyArray<Record<string, unknown>>> {
    if (keys.length === 0) {
      return [];
    }

    const maxRetries = options.maxRetries ?? DEFAULT_BATCH_GET_MAX_RETRIES;
    const results: Record<string, unknown>[] = [];

    for (let offset = 0; offset < keys.length; offset += BATCH_GET_MAX_KEYS) {
      const chunk = keys.slice(offset, offset + BATCH_GET_MAX_KEYS);
      let pendingKeys: Record<string, AttributeValue>[] = chunk.map((k) => marshall(k));
      let attempt = 0;

      while (pendingKeys.length > 0) {
        const requestEntry: KeysAndAttributes = {
          Keys: pendingKeys,
          ...(options.projectionExpression !== undefined
            ? { ProjectionExpression: options.projectionExpression }
            : {}),
          ...(options.expressionAttributeNames !== undefined
            ? { ExpressionAttributeNames: options.expressionAttributeNames }
            : {}),
        };

        const input: BatchGetItemCommandInput = {
          RequestItems: { [tableName]: requestEntry },
        };

        const response = await this.client.send(
          new BatchGetItemCommand(input),
          ...(options.signal !== undefined ? [{ abortSignal: options.signal }] : []),
        );

        const tableItems = response.Responses?.[tableName];
        if (tableItems) {
          for (const item of tableItems) {
            results.push(unmarshall(item));
          }
        }

        const unprocessed = response.UnprocessedKeys?.[tableName]?.Keys;
        if (!unprocessed || unprocessed.length === 0) {
          break;
        }

        if (attempt >= maxRetries) {
          throw new Error(
            `BatchGetItem on "${tableName}" still has ${unprocessed.length} unprocessed keys after ${maxRetries} retries`,
          );
        }

        const delayMs = Math.min(100 * 2 ** attempt, 2000);
        await delay(delayMs);
        pendingKeys = unprocessed;
        attempt++;
      }
    }

    return results;
  }
}
