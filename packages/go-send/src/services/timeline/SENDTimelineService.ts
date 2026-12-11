/**
 * SEND Timeline Service - Handles DynamoDB operations for timeline retrieval
 */

import type { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { QueryCommand } from '@aws-sdk/client-dynamodb';
import type { AttributeValue, QueryCommandInput, QueryCommandOutput } from '@aws-sdk/client-dynamodb';
import { unmarshall } from '@aws-sdk/util-dynamodb';

import type { SENDParsedIun } from './models/SENDParsedIun.js';
import type { SENDTimelineElement } from './models/SENDTimelineElement.js';
import type { SENDTimelineQueryOptions } from './models/SENDTimelineQueryOptions.js';
import type { SENDTimelineResult } from './models/SENDTimelineResult.js';
import { sortTimelineElements } from './sortTimelineElements.js';

/** Hardcoded table name for pn-Timelines */
const TIMELINES_TABLE_NAME = 'pn-Timelines';

/** Chunk size for concurrent requests */
const CHUNK_SIZE = 10;

/**
 * DynamoDB item structure for timeline elements
 */
interface DynamoDBTimelineItem {
  readonly iun?: { readonly S?: string };
  readonly paId?: { readonly S?: string };
  readonly timelineElementId?: { readonly S?: string };
  readonly category?: { readonly S?: string };
  readonly timestamp?: { readonly S?: string };
  readonly notificationSentAt?: { readonly S?: string };
}

type SENDTimelineProgressHandler = (current: number, total: number) => void;

/**
 * Service for interacting with AWS DynamoDB to retrieve SEND notification timelines.
 *
 * Receives a pre-configured DynamoDBClient from AWSClientProvider.
 * The client lifecycle is managed by GOScript, not by this service.
 *
 * @example
 * ```typescript
 * import { SENDTimelineService } from '@go-automation/go-send';
 *
 * const timelineService = new SENDTimelineService(script.aws.clients.dynamoDB);
 * const results = await timelineService.queryTimelines(parsedIuns);
 * ```
 */
export class SENDTimelineService {
  constructor(private readonly client: DynamoDBClient) {}

  /**
   * Queries the timeline for a single IUN from DynamoDB
   *
   * @param parsedIun - Parsed IUN with optional date filter
   * @param options - `includeRecord` attaches to each element its whole row, `details` included
   * @returns SENDTimelineResult for the IUN
   *
   * @example
   * ```typescript
   * const result = await service.queryTimeline({ iun: 'ABC-123', dateFilter: null });
   * const withRows = await service.queryTimeline({ iun: 'ABC-123', dateFilter: null }, { includeRecord: true });
   * ```
   */
  async queryTimeline(parsedIun: SENDParsedIun, options: SENDTimelineQueryOptions = {}): Promise<SENDTimelineResult> {
    const input: QueryCommandInput = {
      TableName: TIMELINES_TABLE_NAME,
      KeyConditionExpression: 'iun = :val',
      ExpressionAttributeValues: {
        ':val': { S: parsedIun.iun },
      },
    };

    const items = await this.queryAllPages(input);
    return this.buildTimelineResult(parsedIun, items, options.includeRecord === true);
  }

  /**
   * Queries only `timelineElementId`, `category` and `timestamp` of the
   * timeline of an IUN (all pages), sorted by timestamp.
   *
   * Lighter than {@link queryTimeline}: used by polling loops that check the
   * timeline many times (e.g. the requestId stage of `Dispatch`).
   *
   * @param iun - Notification IUN
   * @returns Timeline elements sorted by instant (not by string), then by id
   */
  async queryTimelineElements(iun: string): Promise<ReadonlyArray<SENDTimelineElement>> {
    const items = await this.queryAllPages({
      TableName: TIMELINES_TABLE_NAME,
      KeyConditionExpression: 'iun = :val',
      ExpressionAttributeValues: { ':val': { S: iun } },
      ExpressionAttributeNames: { '#ts': 'timestamp' },
      ProjectionExpression: 'timelineElementId, category, #ts',
    });
    const elements: SENDTimelineElement[] = [];
    for (const item of items) {
      const timelineElementId = item.timelineElementId?.S;
      const category = item.category?.S;
      const timestamp = item.timestamp?.S;
      if (timelineElementId && category && timestamp) elements.push({ timelineElementId, category, timestamp });
    }
    return sortTimelineElements(elements);
  }

  /**
   * Runs a query following `LastEvaluatedKey` until the last page.
   */
  private async queryAllPages(input: QueryCommandInput): Promise<ReadonlyArray<DynamoDBTimelineItem>> {
    const items: DynamoDBTimelineItem[] = [];
    let exclusiveStartKey: Record<string, AttributeValue> | undefined;
    do {
      const command: QueryCommand = new QueryCommand({
        ...input,
        ...(exclusiveStartKey !== undefined && { ExclusiveStartKey: exclusiveStartKey }),
      });
      const response: QueryCommandOutput = await this.client.send(command);
      items.push(...((response.Items ?? []) as ReadonlyArray<DynamoDBTimelineItem>));
      exclusiveStartKey = response.LastEvaluatedKey;
    } while (exclusiveStartKey !== undefined);
    return items;
  }

  /**
   * Queries timelines for multiple IUNs with concurrent chunked requests
   *
   * Uses Promise.all with chunking for controlled concurrency (10 concurrent requests).
   * Complexity: O(N) where N is the number of IUNs
   *
   * @param parsedIuns - Array of parsed IUNs to query
   * @param onProgress - Optional callback for progress updates
   * @returns Array of SENDTimelineResult objects
   *
   * @example
   * ```typescript
   * const results = await service.queryTimelines(parsedIuns, (current, total) => {
   *   console.log(`Processed ${current}/${total}`);
   * });
   * ```
   */
  async queryTimelines(
    parsedIuns: ReadonlyArray<SENDParsedIun>,
    onProgress?: SENDTimelineProgressHandler,
  ): Promise<ReadonlyArray<SENDTimelineResult>> {
    const total = parsedIuns.length;
    const results: SENDTimelineResult[] = [];
    let processed = 0;

    // Process in chunks of CHUNK_SIZE
    for (let i = 0; i < parsedIuns.length; i += CHUNK_SIZE) {
      const chunk = parsedIuns.slice(i, i + CHUNK_SIZE);

      const chunkResults = await Promise.all(chunk.map(async (parsedIun) => this.queryTimeline(parsedIun)));

      results.push(...chunkResults);
      processed += chunk.length;

      if (onProgress) {
        onProgress(processed, total);
      }
    }

    return results;
  }

  /**
   * Builds a SENDTimelineResult from DynamoDB items
   *
   * @param parsedIun - The parsed IUN being processed
   * @param items - Raw DynamoDB items
   * @param includeRecord - Whether to attach to each element its whole row
   * @returns Formatted SENDTimelineResult
   */
  private buildTimelineResult(
    parsedIun: SENDParsedIun,
    items: ReadonlyArray<DynamoDBTimelineItem>,
    includeRecord: boolean,
  ): SENDTimelineResult {
    const timelineElements: SENDTimelineElement[] = [];
    let paId: string | null = null;
    let notificationSentAt: string | null = null;

    for (const item of items) {
      // Extract paId from first item
      if (paId === null && item.paId?.S) {
        paId = item.paId.S;
      }

      // Extract notificationSentAt
      if (item.notificationSentAt?.S) {
        notificationSentAt = item.notificationSentAt.S;
      }

      const timelineElementId = item.timelineElementId?.S;
      const category = item.category?.S;
      const timestamp = item.timestamp?.S;

      // Skip if missing required fields
      if (!timelineElementId || !category || !timestamp) {
        continue;
      }

      // Apply date filter if present
      if (parsedIun.dateFilter) {
        const itemDate = timestamp.substring(0, 10);
        const filterDate = parsedIun.dateFilter.substring(0, 10);

        // Skip items older than the filter date
        if (itemDate < filterDate) {
          continue;
        }
      }

      timelineElements.push({
        timelineElementId,
        category,
        timestamp,
        // Safe: the item is the raw row returned by DynamoDB, narrowed above only to read its known fields
        ...(includeRecord && { record: unmarshall(item as Record<string, AttributeValue>) }),
      });
    }

    return {
      iun: parsedIun.iun,
      paId,
      notificationSentAt,
      timeline: sortTimelineElements(timelineElements),
    };
  }
}
