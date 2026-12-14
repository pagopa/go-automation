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
        if (operation === 'describe-alarms') return { MetricAlarms: [], CompositeAlarms: [{ AlarmName: args[1] }] };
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
      ['ERROR', 'DENIED'],
    );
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
