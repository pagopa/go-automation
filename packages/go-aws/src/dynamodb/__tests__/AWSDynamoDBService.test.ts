import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  BatchGetItemCommand,
  GetItemCommand,
  PutItemCommand,
  QueryCommand,
  UpdateItemCommand,
  type DynamoDBClient,
} from '@aws-sdk/client-dynamodb';

import { FakeAwsClient } from '../../__tests__/helpers/FakeAwsClient.js';
import { AWSDynamoDBService } from '../AWSDynamoDBService.js';

describe('AWSDynamoDBService', () => {
  it('queries with pagination and unmarshalls items', async () => {
    const client = new FakeAwsClient([
      { Items: [{ id: { S: '1' } }], LastEvaluatedKey: { id: { S: '1' } } },
      { Items: [{ id: { S: '2' } }] },
    ]);

    const rows = await new AWSDynamoDBService(client.as<DynamoDBClient>()).query('table', 'pk = :pk', {
      ':pk': { S: 'value' },
    });

    assert.deepStrictEqual(rows, [{ id: '1' }, { id: '2' }]);
    assert.deepStrictEqual(client.inputs(QueryCommand)[1]?.['ExclusiveStartKey'], { id: { S: '1' } });
  });

  it('delegates get, update and put operations to DynamoDB', async () => {
    const client = new FakeAwsClient([{ Item: { id: { S: '1' } } }, {}, {}]);
    const service = new AWSDynamoDBService(client.as<DynamoDBClient>());

    assert.deepStrictEqual(await service.getItem('table', { id: '1' }), { id: '1' });
    await service.updateItem('table', { id: '1' }, 'SET #s = :status', { ':status': 'DONE' }, { '#s': 'status' });
    await service.putItem('table', { id: '2' });

    assert.deepStrictEqual(
      client.commands.map((command) => command.constructor),
      [GetItemCommand, UpdateItemCommand, PutItemCommand],
    );
  });

  it('batchGetItems returns empty array for empty keys', async () => {
    const client = new FakeAwsClient([]);
    const service = new AWSDynamoDBService(client.as<DynamoDBClient>());

    const rows = await service.batchGetItems('table', []);
    assert.deepStrictEqual(rows, []);
    assert.equal(client.commands.length, 0);
  });

  it('batchGetItems chunks keys by 100 and retries UnprocessedKeys', async () => {
    const keys = Array.from({ length: 105 }, (_, i) => ({ requestId: `id-${i}` }));
    const client = new FakeAwsClient([
      {
        Responses: { table: [{ requestId: { S: 'id-0' }, statusRequest: { S: 'sent' } }] },
        UnprocessedKeys: { table: { Keys: [{ requestId: { S: 'id-1' } }] } },
      },
      {
        Responses: { table: [{ requestId: { S: 'id-1' }, statusRequest: { S: 'error' } }] },
      },
      {
        Responses: { table: [{ requestId: { S: 'id-100' }, statusRequest: { S: 'booked' } }] },
      },
    ]);

    const service = new AWSDynamoDBService(client.as<DynamoDBClient>());
    const rows = await service.batchGetItems('table', keys, {
      projectionExpression: 'requestId, statusRequest',
    });

    assert.deepStrictEqual(rows, [
      { requestId: 'id-0', statusRequest: 'sent' },
      { requestId: 'id-1', statusRequest: 'error' },
      { requestId: 'id-100', statusRequest: 'booked' },
    ]);
    assert.equal(client.inputs(BatchGetItemCommand).length, 3);
  });
});
