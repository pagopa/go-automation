import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { UpdateItemCommand } from '@aws-sdk/client-dynamodb';
import type { DynamoDBClient } from '@aws-sdk/client-dynamodb';

import { FakeAwsClient } from '../../__tests__/helpers/FakeAwsClient.js';
import { AWSDynamoDBService } from '../AWSDynamoDBService.js';

/** An error carrying the name the SDK gives a failed DynamoDB request. */
function namedError(name: string): Error {
  const error = new Error('rejected');
  error.name = name;
  return error;
}

const KEY = { requestId: 'r', addressType: 'AR_ADDRESS' };

describe('AWSDynamoDBService.updateItemIfUnchanged', () => {
  it('conditions the write on the value that was read', async () => {
    const client = new FakeAwsClient([{}]);

    const written = await new AWSDynamoDBService(client.as<DynamoDBClient>()).updateItemIfUnchanged(
      'pn-PaperAddress',
      KEY,
      'ttl',
      1792695542,
      1824231542,
    );

    assert.equal(written, true);
    const input = client.inputs(UpdateItemCommand)[0];
    assert.equal(input?.['UpdateExpression'], 'SET #a = :updated');
    assert.equal(input?.['ConditionExpression'], '#a = :expected');
    assert.deepEqual(input?.['ExpressionAttributeNames'], { '#a': 'ttl' });
    assert.deepEqual(input?.['ExpressionAttributeValues'], {
      ':updated': { N: '1824231542' },
      ':expected': { N: '1792695542' },
    });
  });

  it('reports a value that moved as false rather than throwing', async () => {
    // A double run is the case this exists for: the second one must be a
    // refusal the caller can report, not a second extension nobody sees.
    const client = new FakeAwsClient([namedError('ConditionalCheckFailedException')]);

    const written = await new AWSDynamoDBService(client.as<DynamoDBClient>()).updateItemIfUnchanged(
      'pn-PaperAddress',
      KEY,
      'ttl',
      1792695542,
      1824231542,
    );

    assert.equal(written, false);
  });

  it('still throws on any other failure, which is not a refusal', async () => {
    const client = new FakeAwsClient([namedError('AccessDeniedException')]);

    await assert.rejects(
      async () =>
        await new AWSDynamoDBService(client.as<DynamoDBClient>()).updateItemIfUnchanged(
          'pn-PaperAddress',
          KEY,
          'ttl',
          1,
          2,
        ),
      /rejected/,
    );
  });

  it('keys the update on every key attribute, not only the partition key', async () => {
    // One requestId is three rows in pn-PaperAddress, one per addressType.
    // A key missing the range attribute would address none of them.
    const client = new FakeAwsClient([{}]);

    await new AWSDynamoDBService(client.as<DynamoDBClient>()).updateItemIfUnchanged(
      'pn-PaperAddress',
      { requestId: 'r', addressType: 'SENDER_ADDRES' },
      'ttl',
      1,
      2,
    );

    assert.deepEqual(client.inputs(UpdateItemCommand)[0]?.['Key'], {
      requestId: { S: 'r' },
      addressType: { S: 'SENDER_ADDRES' },
    });
  });

  it('forwards the abort signal to the SDK', async () => {
    const client = new FakeAwsClient([{}]);
    const controller = new AbortController();

    await new AWSDynamoDBService(client.as<DynamoDBClient>()).updateItemIfUnchanged(
      'pn-PaperAddress',
      KEY,
      'ttl',
      1,
      2,
      controller.signal,
    );

    assert.deepEqual(client.sendOptions[0], { abortSignal: controller.signal });
  });
});
