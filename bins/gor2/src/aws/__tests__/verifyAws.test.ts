import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { AwsReadError } from '../AwsReadError.js';
import { verifyAws } from '../verifyAws.js';
import type { AwsReader } from '../../types/AwsReader.js';
import type { Dossier } from '../../types/Dossier.js';

const DOSSIER: Dossier = {
  source: { kind: 'yaml', ref: 'x.yaml', title: 'x' },
  alarm: { name: 'pn-x-Alarm', environments: [] },
  resources: {
    logGroups: ['arn:aws:logs:eu-south-1:123456789012:log-group:/aws/ecs/pn-x:*', '/aws/ecs/pn-y'],
    lambdas: ['pn-missing-lambda', 'pn-other-Lambda'],
    apis: ['pn-x-api'],
    services: [],
    downstreams: [],
  },
  knownCases: [],
  changelog: [],
};

type AnswerFn = (service: string, operation: string, args: ReadonlyArray<string>, profile: string) => unknown;

function reader(answer: AnswerFn): AwsReader {
  return {
    read: async (service, operation, args, profile) => {
      await Promise.resolve();
      return answer(service, operation, args, profile);
    },
  };
}

describe('verifyAws', () => {
  it('finds a composite alarm, a log group written as ARN, and resources in the second profile', async () => {
    const checks = await verifyAws(
      DOSSIER,
      reader((service, operation, args, profile) => {
        if (operation === 'describe-alarms')
          return { MetricAlarms: [], CompositeAlarms: [{ AlarmName: 'pn-x-Alarm' }] };
        if (operation === 'describe-log-groups') {
          return profile === 'b' || args[1] === '/aws/ecs/pn-x'
            ? { logGroups: [{ logGroupName: args[1] }] }
            : { logGroups: [] };
        }
        if (operation === 'get-function-configuration') {
          if (args[1] === 'pn-missing-lambda') throw new AwsReadError('Not found', 'NOT_FOUND');
          if (profile === 'a') throw new AwsReadError('Denied', 'DENIED');
          return { FunctionName: args[1] };
        }
        if (service === 'apigateway') return { items: [{ name: 'pn-x-api' }] };
        return { Items: [] };
      }),
      ['a', 'b'],
      'eu-south-1',
    );
    assert.deepEqual(
      checks.map((check) => [check.kind, check.name, check.status, check.profile]),
      [
        ['alarm', 'pn-x-Alarm', 'FOUND', 'a'],
        ['logGroup', '/aws/ecs/pn-x', 'FOUND', 'a'],
        ['logGroup', '/aws/ecs/pn-y', 'FOUND', 'b'],
        ['lambda', 'pn-missing-lambda', 'ABSENT', undefined],
        ['lambda', 'pn-other-Lambda', 'FOUND', 'b'],
        ['api', 'pn-x-api', 'FOUND', 'a'],
      ],
    );
  });

  it('reports DENIED when no profile found it and one was refused, ERROR when a read failed', async () => {
    const only = { ...DOSSIER, resources: { ...DOSSIER.resources, logGroups: [], lambdas: ['pn-z-Lambda'], apis: [] } };
    const checks = await verifyAws(
      only,
      reader((_service, operation, _args, profile) => {
        if (operation === 'describe-alarms') throw new AwsReadError('Failed', 'ERROR');
        if (profile === 'a') throw new AwsReadError('Denied', 'DENIED');
        throw new AwsReadError('Not found', 'NOT_FOUND');
      }),
      ['a', 'b'],
      'eu-south-1',
    );
    assert.deepEqual(
      checks.map((check) => check.status),
      ['ERROR', 'DENIED', 'ERROR', 'ERROR'],
    );
  });

  const noResources = { ...DOSSIER.resources, logGroups: [], lambdas: [], apis: [] };
  const byProfile: Readonly<Record<string, ReadonlyArray<string>>> = {
    prod: ['interop-x-prod-apigw-5xx', 'interop-y-errors-prod'],
    att: ['interop-x-att-apigw-5xx', 'interop-att-z-att-apigw-4xx'],
  };
  const alarms = reader((_service, _operation, args, profile) => ({
    MetricAlarms: (byProfile[profile] ?? [])
      .filter((name) => args[0] !== '--alarm-names' || args[1] === name)
      .map((name) => ({ AlarmName: name })),
  }));

  it('checks every alarm of the runbook, each with its environment', async () => {
    const checks = await verifyAws(
      { ...DOSSIER, alarm: { name: 'interop-x-apigw-5xx', environments: [] }, resources: noResources },
      alarms,
      ['prod', 'att'],
      'eu-south-1',
      { alarmNames: ['interop-x-prod-apigw-5xx', 'interop-x-att-apigw-5xx', 'interop-x-test-apigw-5xx'] },
    );
    assert.deepEqual(
      checks.map((check) => [check.name, check.environment, check.status, check.profile]),
      [
        ['interop-x-prod-apigw-5xx', 'prod', 'FOUND', 'prod'],
        ['interop-x-att-apigw-5xx', 'att', 'FOUND', 'att'],
        ['interop-x-test-apigw-5xx', 'test', 'ABSENT', undefined],
      ],
    );
  });

  it('checks a log group written with <env> once per environment of the alarms', async () => {
    const names: string[] = [];
    await verifyAws(
      { ...DOSSIER, resources: { ...noResources, logGroups: ['/aws/eks/cluster-<env>/application', '/aws/fixed'] } },
      reader((_service, operation, args) => {
        if (operation === 'describe-log-groups') names.push(args[1] ?? '');
        return {};
      }),
      ['prod'],
      'eu-south-1',
      { alarmNames: ['x-errors-prod', 'x-errors-att'] },
    );
    assert.deepEqual(names.sort(), [
      '/aws/eks/cluster-att/application',
      '/aws/eks/cluster-prod/application',
      '/aws/fixed',
    ]);
  });

  it('without a runbook finds the alarms of every environment, and keeps the source name when there is none', async () => {
    const verify = async (name: string): Promise<ReadonlyArray<readonly [string, string]>> =>
      (
        await verifyAws(
          { ...DOSSIER, alarm: { name, environments: [] }, resources: noResources },
          alarms,
          ['prod', 'att'],
          'eu-south-1',
        )
      ).map((check) => [check.name, check.status] as const);
    const found = [
      ['interop-x-att-apigw-5xx', 'FOUND'],
      ['interop-x-prod-apigw-5xx', 'FOUND'],
    ];
    assert.deepEqual(await verify('interop-x-apigw-5xx'), found);
    assert.deepEqual(await verify('interop-x-prod-apigw-5xx'), found);
    assert.deepEqual(await verify('interop-att-z-att-apigw-4xx'), [['interop-att-z-att-apigw-4xx', 'FOUND']]);
    assert.deepEqual(await verify('interop-w-errors'), [['interop-w-errors', 'ABSENT']]);
  });

  it('reports each profile that cannot list the alarms, even when another one finds the alarm of the source', async () => {
    for (const status of ['DENIED', 'ERROR'] as const) {
      const checks = await verifyAws(
        { ...DOSSIER, alarm: { name: 'interop-x-prod-apigw-5xx', environments: [] }, resources: noResources },
        reader(async (service, operation, args, profile) => {
          if (profile === 'att') throw new AwsReadError('No list', status);
          return alarms.read(service, operation, args, profile, 'eu-south-1');
        }),
        ['prod', 'att'],
        'eu-south-1',
      );
      assert.deepEqual(
        checks.map((check) => [check.name, check.status, check.profile, check.detail]),
        [
          ['interop-x-prod-apigw-5xx', 'FOUND', 'prod', undefined],
          ['interop-x-prod-apigw-5xx', status, 'att', 'Alarm search by environment failed: No list'],
        ],
      );
    }
  });

  it('needs at least one profile', async () => {
    await assert.rejects(
      verifyAws(
        DOSSIER,
        reader(() => ({})),
        [],
        'eu-south-1',
      ),
      /--aws-profiles/,
    );
  });
});
