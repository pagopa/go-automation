import assert from 'node:assert/strict';
import test from 'node:test';
import type { AlarmLogRow } from '../../types/AlarmLogRow.js';
import type { LogCacheKey } from '../../types/LogCacheKey.js';
import { alarmOccurrence, withTemporaryCache, cacheIn } from './logFixtures.js';

const key: LogCacheKey = {
  alarmName: 'k8s-interop-be-catalog-process-errors-prod',
  logGroup: '/logs/test',
  query: 'filter @message like /ERROR/\n| limit 10000',
  start: '2026-11-25T13:13:15.000Z',
  end: '2026-11-25T13:15:15.000Z',
};
const rows: ReadonlyArray<AlarmLogRow> = [
  { text: 'error one', timestamp: 1, pointer: 'a' },
  { text: 'error "two" \t é', timestamp: 2 },
];
const read = {
  occurrence: alarmOccurrence(),
  rows,
  rowsReceived: 3,
  truncated: false,
  statistics: { recordsMatched: 3, recordsScanned: 10, bytesScanned: 2048 },
};

async function collect(iterable: AsyncIterable<AlarmLogRow>): Promise<AlarmLogRow[]> {
  const items: AlarmLogRow[] = [];
  for await (const item of iterable) items.push(item);
  return items;
}

test('OccurrenceLogCache writes the rows and the entry and reads them back in order', async () => {
  await withTemporaryCache(async (directory) => {
    const cache = cacheIn(directory);
    assert.equal(await cache.find(key), undefined);
    const entry = await cache.save(key, read);
    assert.deepEqual(await cache.find(key), entry);
    assert.equal(entry.profile, 'test-profile');
    assert.equal(entry.region, 'eu-south-1');
    assert.equal(entry.rowCount, 2);
    assert.equal(entry.rowsReceived, 3);
    assert.deepEqual(await collect(cache.rows(key)), rows);
    assert.deepEqual(await collect(cache.rows(key)), rows);
    assert.equal(await cacheIn(directory, true).find(key), undefined);
  });
});

test('OccurrenceLogCache separates every part of the key', async () => {
  await withTemporaryCache(async (directory) => {
    const cache = cacheIn(directory);
    await cache.save(key, read);
    for (const changed of [
      { ...key, alarmName: 'other-alarm' },
      { ...key, logGroup: '/logs/other' },
      { ...key, query: `${key.query} ` },
      { ...key, start: '2026-11-25T13:13:16.000Z' },
      { ...key, end: '2026-11-25T13:15:16.000Z' },
    ]) {
      assert.equal(await cache.find(changed), undefined);
    }
    assert.equal(await cacheIn(directory, false, 'other-profile').find(key), undefined);
    assert.equal(await cacheIn(directory, false, 'test-profile', 'eu-west-1').find(key), undefined);
  });
});

test('OccurrenceLogCache names the file it cannot read', async () => {
  await withTemporaryCache(async (directory) => {
    const cache = cacheIn(directory);
    await assert.rejects(collect(cache.rows(key)), (error: Error) => error.message.includes(directory));
  });
});

test('OccurrenceLogCache drops the previous entry when a refresh is interrupted while writing the rows', async () => {
  await withTemporaryCache(async (directory) => {
    await cacheIn(directory).save(key, read);
    const interrupted = {
      toJSON(): never {
        throw new Error('interrupted');
      },
    } as unknown as AlarmLogRow;
    await assert.rejects(
      cacheIn(directory, true).save(key, { ...read, rows: [{ text: 'error one', timestamp: 1 }, interrupted] }),
      /interrupted/,
    );
    assert.equal(await cacheIn(directory).find(key), undefined);
  });
});
