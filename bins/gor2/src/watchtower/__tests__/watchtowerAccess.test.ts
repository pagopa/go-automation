import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import type { WatchtowerClient } from '@go-automation/go-watchtower-client';

import {
  environmentPairs,
  resolveWatchtowerTargets,
  watchtowerCredentials,
  watchtowerFromEnv,
} from '../watchtowerAccess.js';

describe('watchtowerAccess', () => {
  it('accepts an API key or email and password, over HTTPS or HTTP to this computer only', () => {
    assert.equal(
      watchtowerFromEnv({ WATCHTOWER_API_URL: 'https://wt.example.com', WATCHTOWER_API_KEY: 'k' }).baseUrl,
      'https://wt.example.com',
    );
    assert.ok(
      watchtowerFromEnv({
        WATCHTOWER_BASE_URL: 'http://localhost:3000',
        WATCHTOWER_EMAIL: 'a',
        WATCHTOWER_PASSWORD: 'b',
      }),
    );
    assert.throws(
      () => watchtowerFromEnv({ WATCHTOWER_API_URL: 'http://wt.example.com', WATCHTOWER_API_KEY: 'k' }),
      /HTTPS/,
    );
    assert.throws(
      () => watchtowerFromEnv({ WATCHTOWER_API_URL: 'https://wt.example.com', WATCHTOWER_EMAIL: 'a' }),
      /Set/,
    );
    assert.throws(() => watchtowerFromEnv({}), /Set/);
    assert.equal(
      watchtowerFromEnv({
        WATCHTOWER_BASE_URL: 'https://wt.example.com',
        WATCHTOWER_API_URL: 'http://localhost:3000',
        WATCHTOWER_API_KEY: 'k',
      }).baseUrl,
      'https://wt.example.com',
    );
  });

  it('uses email and password when both are set, otherwise the API key', () => {
    const human = { WATCHTOWER_EMAIL: 'a', WATCHTOWER_PASSWORD: 'b' };
    assert.deepEqual(watchtowerCredentials({ ...human, WATCHTOWER_API_KEY: 'k' }), {
      kind: 'HUMAN',
      email: 'a',
      password: 'b',
    });
    assert.deepEqual(watchtowerCredentials({ WATCHTOWER_EMAIL: 'a', GO_WATCHTOWER_API_KEY: 'k' }), {
      kind: 'API_KEY',
      key: 'k',
    });
    assert.equal(watchtowerCredentials({ WATCHTOWER_EMAIL: 'a' }), undefined);
  });

  it('finds each alarm once, and reports missing names and names found in more than one product', async () => {
    const client = {
      listProducts: async () =>
        Promise.resolve([
          { id: 'p1', name: 'SEND' },
          { id: 'p2', name: 'INTEROP' },
        ]),
      listProductAlarms: async (productId: string) =>
        Promise.resolve(
          productId === 'p1'
            ? [
                { id: 'a1', name: 'alarm-main' },
                { id: 'a2', name: 'alarm-shared' },
              ]
            : [{ id: 'a3', name: 'alarm-shared' }],
        ),
    } as unknown as WatchtowerClient;
    const result = await resolveWatchtowerTargets(client, ['alarm-main', 'alarm-low-traffic', 'alarm-shared']);
    assert.deepEqual(result.targets, [
      { productId: 'p1', productName: 'SEND', alarmId: 'a1', alarmName: 'alarm-main' },
    ]);
    assert.deepEqual(result.missing, ['alarm-low-traffic']);
    assert.deepEqual(result.ambiguous, ['alarm-shared']);
    assert.deepEqual(result.siblings, []);
  });

  it('lists the siblings of an alarm: the same name in another environment, or without one', async () => {
    const client = {
      listProducts: async () => Promise.resolve([{ id: 'p2', name: 'INTEROP' }]),
      listProductAlarms: async () =>
        Promise.resolve(
          ['x-errors', 'x-errors-prod', 'x-errors-test', 'y-errors-test'].map((name) => ({ id: name, name })),
        ),
    } as unknown as WatchtowerClient;
    const result = await resolveWatchtowerTargets(client, ['x-errors-prod', 'x-errors-att']);
    assert.deepEqual(
      result.targets.map((target) => target.alarmName),
      ['x-errors-prod'],
    );
    assert.deepEqual(result.missing, ['x-errors-att']);
    assert.deepEqual(result.siblings, ['x-errors', 'x-errors-test']);
  });

  it('pairs an alarm named after an environment with that one only, any other alarm with every environment', async () => {
    const client = {
      listProductEnvironments: async (productId: string) =>
        Promise.resolve(
          productId === 'p1'
            ? [
                { id: 'e2', name: 'uat', order: 2 },
                { id: 'e1', name: 'prod', order: 1 },
              ]
            : [
                { id: 'e3', name: 'prod', order: 1 },
                { id: 'e4', name: 'att', order: 2 },
              ],
        ),
    } as unknown as WatchtowerClient;
    const send = { productId: 'p1', productName: 'SEND', alarmId: 'a1', alarmName: 'pn-delivery-ApiGwAlarm' };
    const att = { productId: 'p2', productName: 'INTEROP', alarmId: 'a2', alarmName: 'interop-be-x-att-apigw-5xx' };
    const pairs = await environmentPairs(client, [send, att]);
    assert.deepEqual(
      pairs.map((pair) => [pair.target.alarmName, pair.environmentId, pair.environmentName]),
      [
        ['pn-delivery-ApiGwAlarm', 'e1', 'prod'],
        ['pn-delivery-ApiGwAlarm', 'e2', 'uat'],
        ['interop-be-x-att-apigw-5xx', 'e4', 'att'],
      ],
    );
    const prod = await environmentPairs(client, [send, att], 'PROD');
    assert.deepEqual(
      prod.map((pair) => pair.environmentId),
      ['e1'],
    );
  });

  it('pairs the INTEROP alarms with the environments as Watchtower names them', async () => {
    const client = {
      listProductEnvironments: async () =>
        Promise.resolve(
          ['Produzione', 'Collaudo', 'Attestazione', 'Catalog'].map((name, order) => ({ id: name, name, order })),
        ),
    } as unknown as WatchtowerClient;
    const targets = ['x-errors-prod', 'x-errors-test', 'x-att-y-att-apigw-4xx', 'x-errors-prod-public-catalog'].map(
      (alarmName) => ({ productId: 'p2', productName: 'INTEROP', alarmId: alarmName, alarmName }),
    );
    const named = async (environment?: string): Promise<ReadonlyArray<string>> =>
      (await environmentPairs(client, targets, environment)).map(
        (pair) => `${pair.target.alarmName} ${pair.environmentName}`,
      );
    assert.deepEqual(await named(), [
      'x-errors-prod Produzione',
      'x-errors-test Collaudo',
      'x-att-y-att-apigw-4xx Attestazione',
      'x-errors-prod-public-catalog Catalog',
    ]);
    assert.deepEqual(await named('test'), ['x-errors-test Collaudo']);
    assert.deepEqual(await named('Collaudo'), ['x-errors-test Collaudo']);
  });
});
