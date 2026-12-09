import { setTimeout as delay } from 'node:timers/promises';
import type {
  AttributeValue,
  BatchGetItemCommandInput,
  BatchWriteItemCommandOutput,
  DynamoDBClient,
  KeysAndAttributes,
  QueryCommandInput,
  ScanCommandInput,
  ScanCommandOutput,
  WriteRequest,
} from '@aws-sdk/client-dynamodb';
import {
  BatchGetItemCommand,
  BatchWriteItemCommand,
  GetItemCommand,
  PutItemCommand,
  QueryCommand,
  ScanCommand,
  UpdateItemCommand,
} from '@aws-sdk/client-dynamodb';
import { marshall, unmarshall } from '@aws-sdk/util-dynamodb';
import { getErrorMessage } from '@pagopa/go-common/errors';
import { GOBackoff, GODefaultSleeper } from '@pagopa/go-common/polling';

import { DynamoDBBatchWriteError } from './models/DynamoDBBatchWriteError.js';
import type { DynamoDBBatchWriteOptions } from './models/DynamoDBBatchWriteOptions.js';
import type { DynamoDBBatchWriteResult } from './models/DynamoDBBatchWriteResult.js';

/** Default maximum number of items returned by a query to prevent unbounded memory growth. */
const DEFAULT_MAX_ITEMS = 10_000;

/** Error name DynamoDB uses when a condition expression did not hold. */
const CONDITION_FAILED = 'ConditionalCheckFailedException';

/** Hard ceiling DynamoDB places on a single `BatchWriteItem` request. */
const BATCH_WRITE_MAX_ITEMS = 25;

/** Default number of times a batch carrying unprocessed items is re-sent. */
const BATCH_WRITE_MAX_RETRIES = 5;

/** Base delay (ms) before re-sending the unprocessed part of a batch. */
const BATCH_WRITE_RETRY_BASE_MS = 200;

/** Cap (ms) on the delay before re-sending the unprocessed part of a batch. */
const BATCH_WRITE_RETRY_CAP_MS = 5000;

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
   * Sets one attribute, but only while it still holds the value that was read.
   *
   * A compare-and-set, and the reason it exists is that a blind `SET` on a
   * value derived from the same attribute is **not idempotent**: extending a
   * TTL by a year means writing `read + 365d`, so running it twice writes
   * `read + 730d` and nothing anywhere says so. Conditioning the write on the
   * value that was read turns a double run, and a concurrent change, into a
   * refusal that the caller can report instead of silent compounding.
   *
   * A failed condition comes back as `false`, not as a thrown error: it is an
   * ordinary outcome of asking, and the item that moved is usually one row of
   * many. Every other failure still throws.
   *
   * The condition also rejects an item that does not carry the attribute at
   * all, since `#a = :expected` cannot hold when `#a` is absent.
   *
   * @param tableName - Table name
   * @param key - Full item key as a plain object
   * @param attribute - Attribute to compare and then set
   * @param expectedValue - Value the attribute must still have
   * @param newValue - Value to write
   * @param signal - Optional abort signal to cancel the request
   * @returns True when the write happened, false when the value had moved
   */
  async updateItemIfUnchanged(
    tableName: string,
    key: Record<string, unknown>,
    attribute: string,
    expectedValue: unknown,
    newValue: unknown,
    signal?: AbortSignal,
  ): Promise<boolean> {
    return await this.updateIfConditionHolds(
      new UpdateItemCommand({
        TableName: tableName,
        Key: marshall(key),
        UpdateExpression: 'SET #a = :updated',
        ConditionExpression: '#a = :expected',
        ExpressionAttributeNames: { '#a': attribute },
        ExpressionAttributeValues: marshall({ ':updated': newValue, ':expected': expectedValue }),
      }),
      signal,
    );
  }

  /**
   * Sets one attribute, but only on an item that still exists.
   *
   * A plain `UpdateItem` on a missing key **creates** the item, carrying the
   * key and the attribute alone. That is never what a caller updating a row it
   * read meant: the row may have been deleted in between, by a TTL for one.
   * The condition is on the first key attribute, which every stored item has.
   *
   * A missing item comes back as `false`, not as a thrown error. Every other
   * failure still throws.
   *
   * @param tableName - Table name
   * @param key - Full item key as a plain object
   * @param attribute - Attribute to set
   * @param newValue - Value to write
   * @param signal - Optional abort signal to cancel the request
   * @returns True when the write happened, false when the item did not exist
   * @throws Error when the key has no attribute
   */
  async updateItemIfExists(
    tableName: string,
    key: Record<string, unknown>,
    attribute: string,
    newValue: unknown,
    signal?: AbortSignal,
  ): Promise<boolean> {
    const [keyAttribute] = Object.keys(key);
    if (keyAttribute === undefined) throw new Error('updateItemIfExists needs a key with at least one attribute');

    return await this.updateIfConditionHolds(
      new UpdateItemCommand({
        TableName: tableName,
        Key: marshall(key),
        UpdateExpression: 'SET #a = :updated',
        ConditionExpression: 'attribute_exists(#k)',
        ExpressionAttributeNames: { '#a': attribute, '#k': keyAttribute },
        ExpressionAttributeValues: marshall({ ':updated': newValue }),
      }),
      signal,
    );
  }

  /** Sends a conditional update: false when the condition did not hold, throws on anything else. */
  private async updateIfConditionHolds(command: UpdateItemCommand, signal?: AbortSignal): Promise<boolean> {
    try {
      await this.client.send(command, ...(signal !== undefined ? [{ abortSignal: signal }] : []));
      return true;
    } catch (error: unknown) {
      // Decided on the error's name, never on an HTTP status: a failed
      // condition and a denied write are both 400s from this API.
      if (error instanceof Error && error.name === CONDITION_FAILED) return false;
      throw error;
    }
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

  /**
   * Scans a whole table, returning every item in its DynamoDB **wire form**.
   *
   * Deliberately not unmarshalled, which is why the name says so: `query` and
   * `getItem` hand back plain values because their callers want values, but a
   * configuration-parity check compares *representations*. Unmarshalling
   * collapses distinctions the table really holds — `{"N":"1.0"}` and
   * `{"N":"1"}` become the same number, a string set loses its ordering — so a
   * diff built on unmarshalled items reports two different tables as identical.
   *
   * It also keeps the comparison usable from a script, which may not depend on
   * the AWS SDK and so cannot unmarshall the other side of the diff itself.
   *
   * Every page is read: a Scan is the only way to ask "what is actually in this
   * table", and a partial answer would read as missing items.
   *
   * @param tableName - Table name
   * @param signal - Optional abort signal to cancel the scan
   * @returns Every item, each still in its attribute-value form
   */
  async scanRaw(tableName: string, signal?: AbortSignal): Promise<ReadonlyArray<Record<string, unknown>>> {
    const items: Record<string, unknown>[] = [];
    let exclusiveStartKey: Record<string, AttributeValue> | undefined;
    const sendOptions = signal !== undefined ? { abortSignal: signal } : undefined;

    do {
      const input: ScanCommandInput = { TableName: tableName, ExclusiveStartKey: exclusiveStartKey };
      const response: ScanCommandOutput = await this.client.send(new ScanCommand(input), sendOptions);

      if (response.Items) items.push(...response.Items);

      exclusiveStartKey = response.LastEvaluatedKey;
    } while (exclusiveStartKey !== undefined);

    return items;
  }

  /**
   * Updates an item from attributes already in DynamoDB **wire form**, merging
   * them into whatever the table holds.
   *
   * This is the `SET`-only counterpart of {@link batchWriteItemRaw}: attributes
   * the caller does not name are left exactly as they are, where a put replaces
   * the whole item. A table whose configuration file carries only part of each
   * item needs this one, and reaching for the put would silently delete the
   * rest.
   *
   * Placeholders are positional (`#a0`, `:a0`) rather than derived from the
   * attribute name. An expression attribute name only accepts `[A-Za-z0-9_]`,
   * so building `#${name}` breaks on any attribute carrying a dash or a dot —
   * and breaks at call time, on data, not in review.
   *
   * @param tableName - Table name
   * @param key - Full item key, already in wire form
   * @param attributes - Attributes to set, in wire form, **excluding the key**
   * @param signal - Optional abort signal to cancel the request
   * @throws Error when there is no attribute to set
   */
  async updateItemRaw(
    tableName: string,
    key: Record<string, unknown>,
    attributes: Record<string, unknown>,
    signal?: AbortSignal,
  ): Promise<void> {
    const names = Object.keys(attributes);
    if (names.length === 0) {
      // An empty SET is not a no-op to DynamoDB, it is a syntax error. Saying
      // so beats sending it and reporting whatever the service answers.
      throw new Error(`No attribute to update on '${tableName}': the item carries nothing beyond its key`);
    }

    const expressionAttributeNames: Record<string, string> = {};
    const expressionAttributeValues: Record<string, AttributeValue> = {};
    const assignments: string[] = [];

    for (const [position, name] of names.entries()) {
      const placeholder = `a${String(position)}`;
      expressionAttributeNames[`#${placeholder}`] = name;
      expressionAttributeValues[`:${placeholder}`] = attributes[name] as AttributeValue;
      assignments.push(`#${placeholder} = :${placeholder}`);
    }

    await this.client.send(
      new UpdateItemCommand({
        TableName: tableName,
        Key: key as Record<string, AttributeValue>,
        UpdateExpression: `SET ${assignments.join(', ')}`,
        ExpressionAttributeNames: expressionAttributeNames,
        ExpressionAttributeValues: expressionAttributeValues,
      }),
      ...(signal !== undefined ? [{ abortSignal: signal }] : []),
    );
  }

  /**
   * Writes items already in DynamoDB **wire form**, in batches, and reports
   * what it could not write.
   *
   * Two things make this more than a loop over `PutItem`.
   *
   * DynamoDB answers a throttled or oversized `BatchWriteItem` with HTTP 200
   * and the rejected items in `UnprocessedItems`; nothing is thrown. A caller
   * that only guards against an exception therefore records a half-written
   * batch as a complete one, which on an anagrafica load is silent data loss.
   * Those items are re-sent with jittered exponential backoff, and whatever
   * survives that is **returned**, never swallowed.
   *
   * Every request is a `PutRequest`, so an item present in the table and absent
   * from `items` is left alone: this replaces items, it does not reconcile a
   * table against a list.
   *
   * @param tableName - Table name
   * @param items - Items to write, each already in wire form
   * @param options - Batch size, retry budget, progress handler and abort signal
   * @returns How many items were written, and which were not
   * @throws Error when `batchSize` is not a positive integer or `maxRetries` not a non-negative integer
   * @throws DynamoDBBatchWriteError when a request throws after earlier batches were written
   */
  async batchWriteItemRaw(
    tableName: string,
    items: ReadonlyArray<Record<string, unknown>>,
    options: DynamoDBBatchWriteOptions = {},
  ): Promise<DynamoDBBatchWriteResult> {
    const requestedBatchSize = options.batchSize ?? BATCH_WRITE_MAX_ITEMS;
    const maxRetries = options.maxRetries ?? BATCH_WRITE_MAX_RETRIES;

    // Checked before anything is sent: a size of 0 never advances the loop
    // below, and a retry budget of NaN or Infinity is never exhausted.
    if (!Number.isInteger(requestedBatchSize) || requestedBatchSize < 1) {
      throw new Error(`batchSize must be a positive integer, got ${String(requestedBatchSize)}`);
    }
    if (!Number.isInteger(maxRetries) || maxRetries < 0) {
      throw new Error(`maxRetries must be a non-negative integer, got ${String(maxRetries)}`);
    }
    const batchSize = Math.min(requestedBatchSize, BATCH_WRITE_MAX_ITEMS);
    const sendOptions = options.signal !== undefined ? { abortSignal: options.signal } : undefined;

    // `BatchWriteItem` reports rejection in the response body, not by throwing,
    // so `GORetryRunner` — which retries thrown errors — is the wrong
    // primitive. The backoff strategy still comes from the polling module.
    const backoff = GOBackoff.exponentialJittered(BATCH_WRITE_RETRY_BASE_MS, BATCH_WRITE_RETRY_CAP_MS);
    const sleeper = new GODefaultSleeper();

    let written = 0;
    const unprocessed: Record<string, unknown>[] = [];

    let start = 0;
    try {
      for (; start < items.length; start += batchSize) {
        let pending: ReadonlyArray<Record<string, unknown>> = items.slice(start, start + batchSize);
        let attempt = 0;
        let previousDelayMs: number | undefined;
        // Folded into `written` only once the batch settles, so a failure
        // mid-batch leaves that batch wholly in `unconfirmed`, not in both.
        let batchWritten = 0;

        while (pending.length > 0) {
          const response: BatchWriteItemCommandOutput = await this.client.send(
            new BatchWriteItemCommand({
              RequestItems: {
                [tableName]: pending.map((item) => ({ PutRequest: { Item: item as Record<string, AttributeValue> } })),
              },
            }),
            sendOptions,
          );

          const rejected = rejectedItems(response, tableName);
          batchWritten += pending.length - rejected.length;

          if (rejected.length === 0) break;

          if (attempt >= maxRetries) {
            unprocessed.push(...rejected);
            break;
          }

          options.onRetry?.(rejected.length, attempt + 1);

          // Full jitter can return 0 ms, which would re-send the rejected part
          // immediately and deepen the throttling that caused it.
          const delayMs = Math.max(
            BATCH_WRITE_RETRY_BASE_MS,
            backoff({ attempt, ...(previousDelayMs !== undefined ? { previousDelayMs } : {}) }),
          );
          await sleeper.sleep(delayMs, options.signal);

          previousDelayMs = delayMs;
          pending = rejected;
          attempt += 1;
        }

        written += batchWritten;
      }
    } catch (error: unknown) {
      // The batches before `start` are settled: their items are in `written`
      // or `unprocessed`. Everything from `start` on is unknown, because the
      // failing request may or may not have been applied.
      throw new DynamoDBBatchWriteError(
        `Batch write on '${tableName}' failed after ${String(written)} item(s) were written: ${getErrorMessage(error)}`,
        { written, unprocessed, unconfirmed: items.slice(start) },
        error,
      );
    }

    return { written, unprocessed };
  }
}

/**
 * The items a `BatchWriteItem` response reports as not written.
 *
 * @param response - The command output
 * @param tableName - Table the batch targeted
 * @returns Rejected items, in wire form
 */
function rejectedItems(
  response: BatchWriteItemCommandOutput,
  tableName: string,
): ReadonlyArray<Record<string, unknown>> {
  const requests: ReadonlyArray<WriteRequest> = response.UnprocessedItems?.[tableName] ?? [];

  return requests
    .map((request) => request.PutRequest?.Item)
    .filter((item): item is Record<string, AttributeValue> => item !== undefined);
}
