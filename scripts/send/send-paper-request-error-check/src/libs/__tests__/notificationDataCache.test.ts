import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { SENDParsedIun, SENDTimelineQueryOptions, SENDTimelineResult } from '@go-automation/go-send';

import type { PaperRequestAwsServices } from '../../utils/awsClients.js';
import { NotificationDataCache } from '../notificationDataCache.js';

/** Letture fatte dai servizi finti. */
class Reads {
  public timeline = 0;
  public notification = 0;
  public lastTimelineOptions: SENDTimelineQueryOptions | undefined;
  public readonly timelineIuns: string[] = [];
}

/** Lettura finta di pn-Timelines: fallisce la prima lettura degli IUN indicati. */
class FakeTimelineService {
  constructor(
    private readonly reads: Reads,
    private readonly failFirstReadOf: ReadonlySet<string>,
  ) {}

  public async queryTimeline({ iun }: SENDParsedIun, options: SENDTimelineQueryOptions): Promise<SENDTimelineResult> {
    await Promise.resolve();
    this.reads.timeline++;
    this.reads.lastTimelineOptions = options;
    this.reads.timelineIuns.push(iun);
    if (this.failFirstReadOf.has(iun) && this.reads.timeline === 1) throw new Error('throttled');
    return { iun, paId: null, notificationSentAt: null, timeline: [] };
  }
}

/** Lettura finta di pn-Notifications: esiste solo la notifica `B`. */
class FakeDynamoDB {
  constructor(private readonly reads: Reads) {}

  public async query(
    tableName: string,
    keyConditionExpression: string,
    expressionAttributeValues: Readonly<Record<string, { readonly S?: string }>>,
  ): Promise<ReadonlyArray<Record<string, unknown>>> {
    await Promise.resolve();
    assert.equal(tableName, 'pn-Notifications');
    assert.equal(keyConditionExpression, 'iun = :val');
    this.reads.notification++;
    return expressionAttributeValues[':val']?.S === 'B' ? [{ iun: 'B', sentAt: '2025-01-01T00:00:00Z' }] : [];
  }
}

/** Servizi AWS finti della cache. */
class FakeAwsServices {
  public readonly reads = new Reads();
  private readonly timelineService: FakeTimelineService;
  private readonly dynamoDB = new FakeDynamoDB(this.reads);

  constructor(failFirstReadOf: ReadonlySet<string> = new Set()) {
    this.timelineService = new FakeTimelineService(this.reads, failFirstReadOf);
  }

  public timelines(): FakeTimelineService {
    return this.timelineService;
  }

  public coreDynamoDB(): FakeDynamoDB {
    return this.dynamoDB;
  }
}

const cacheOn = (aws: FakeAwsServices): NotificationDataCache =>
  new NotificationDataCache(aws as unknown as PaperRequestAwsServices);

describe('NotificationDataCache', () => {
  it('reads the timeline of an IUN once, with the whole rows', async () => {
    const aws = new FakeAwsServices();
    const cache = cacheOn(aws);

    await Promise.all([cache.timeline('A'), cache.timeline('A')]);
    await cache.timeline('A');

    assert.equal(aws.reads.timeline, 1);
    assert.deepEqual(aws.reads.timelineIuns, ['A']);
    assert.deepEqual(aws.reads.lastTimelineOptions, { includeRecord: true });
  });

  it('reads the notification of an IUN once, also when it does not exist', async () => {
    const aws = new FakeAwsServices();
    const cache = cacheOn(aws);

    assert.equal(await cache.notification('A'), undefined);
    assert.equal(await cache.notification('A'), undefined);
    assert.equal(aws.reads.notification, 1);
    assert.deepEqual(await cache.notification('B'), { iun: 'B', sentAt: '2025-01-01T00:00:00Z' });
    assert.equal(aws.reads.notification, 2);
  });

  it('does not keep a failed read: the next request reads again', async () => {
    const aws = new FakeAwsServices(new Set(['A']));
    const cache = cacheOn(aws);

    const [first, second] = await Promise.allSettled([cache.timeline('A'), cache.timeline('A')]);
    assert.equal(first.status, 'rejected');
    assert.equal(second.status, 'rejected');
    assert.equal(aws.reads.timeline, 1);
    assert.equal((await cache.timeline('A')).iun, 'A');
    assert.equal(aws.reads.timeline, 2);
  });
});
