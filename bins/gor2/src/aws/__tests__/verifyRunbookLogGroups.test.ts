import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { parseAwsAccountDirectory } from '@pagopa/go-aws/profiles';
import * as common from '@pagopa/go-runbook/toolkits/common';
import type { LogTarget } from '@pagopa/go-runbook/toolkits/common';

import { verifyRunbookLogGroups } from '../verifyRunbookLogGroups.js';
import type { AwsReader } from '../../types/AwsReader.js';

const CORE = common.parseAwsLogicalAccount('send/core');
const CONFINFO = common.parseAwsLogicalAccount('send/confinfo');
const DIRECTORY = parseAwsAccountDirectory([
  'send/core/prod=000000000101',
  'send/confinfo/prod=000000000102',
  'send/core/uat=000000000201',
  'send/confinfo/uat=000000000202',
]);
const PROFILES: Readonly<Record<string, string>> = {
  'core-prod': '000000000101',
  'confinfo-prod': '000000000102',
  'core-uat': '000000000201',
  'confinfo-uat': '000000000202',
};
const GROUPS: Readonly<Record<string, ReadonlyArray<string>>> = {
  '000000000101': ['/aws/ecs/pn-delivery', 'access-prod'],
  '000000000102': ['/aws/ecs/pn-data-vault-sep'],
  '000000000201': ['/aws/ecs/pn-delivery', 'access-uat'],
  '000000000202': ['/aws/ecs/pn-data-vault-sep'],
};

function reader(): AwsReader {
  return {
    read: async (service, _operation, args, profile) => {
      await Promise.resolve();
      const account = PROFILES[profile];
      if (account === undefined) throw new Error(`unknown profile ${profile}`);
      if (service === 'sts') return { Account: account };
      return {
        logGroups: (GROUPS[account] ?? []).filter((name) => name === args[1]).map((name) => ({ logGroupName: name })),
      };
    },
  };
}

async function verify(
  targets: ReadonlyArray<LogTarget>,
  profiles: ReadonlyArray<string> = Object.keys(PROFILES),
): Promise<ReadonlyArray<Readonly<Record<string, string | undefined>>>> {
  const checks = await verifyRunbookLogGroups({ common }, targets, {
    directory: DIRECTORY,
    reader: reader(),
    profiles,
    region: 'eu-south-1',
  });
  return checks.map(({ name, environment, account, status, profile }) => ({
    name,
    environment,
    account,
    status,
    profile,
  }));
}

describe('verifyRunbookLogGroups', () => {
  it('finds each log group with its name of the environment, with the profile of its own account', async () => {
    assert.deepEqual(
      await verify([{ logGroup: { account: CORE, name: { prod: 'access-prod', uat: 'access-uat' } } }]),
      [
        { name: 'access-prod', environment: 'prod', account: 'send/core', status: 'FOUND', profile: 'core-prod' },
        { name: 'access-uat', environment: 'uat', account: 'send/core', status: 'FOUND', profile: 'core-uat' },
      ],
    );
  });

  it('finds no confinfo log group declared in the core, although the confinfo profile has it', async () => {
    const checks = await verify([{ logGroup: { account: CORE, name: '/aws/ecs/pn-data-vault-sep' } }]);
    assert.deepEqual(
      checks.map(({ status, profile }) => [status, profile]),
      [
        ['ABSENT', 'core-prod'],
        ['ABSENT', 'core-uat'],
      ],
    );
  });

  it('fails a log group without the name of an expected environment, and skips the environments a reader excludes', async () => {
    const prodOnly: LogTarget = { logGroup: { account: CORE, name: { prod: 'access-prod' } } };
    assert.deepEqual(
      (await verify([prodOnly])).map(({ environment, status }) => [environment, status]),
      [
        ['prod', 'FOUND'],
        ['uat', 'INVALID'],
      ],
    );
    const selection = {
      subject: 'spid',
      accounts: [CORE],
      scope: 'occurrence-account',
      environments: ['prod'],
    } as const;
    assert.deepEqual(
      (await verify([prodOnly, { logGroup: '/aws/ecs/pn-delivery', selection }])).map(({ environment, status }) => [
        environment,
        status,
      ]),
      [
        ['prod', 'FOUND'],
        ['prod', 'FOUND'],
        ['uat', 'NOT_APPLICABLE'],
        ['uat', 'NOT_APPLICABLE'],
      ],
    );
  });

  it('reports an account without a profile as not verified, and reads a string in every selected account', async () => {
    const selection = { subject: 'logsaver', accounts: [CORE, CONFINFO], scope: 'every-account' } as const;
    const checks = await verify([{ logGroup: '/aws/ecs/pn-delivery', selection }], ['core-prod', 'core-uat']);
    assert.deepEqual(
      checks.map(({ environment, account, status }) => [environment, account, status]),
      [
        ['prod', 'send/core', 'FOUND'],
        ['prod', 'send/confinfo', 'NO_PROFILE'],
        ['uat', 'send/core', 'FOUND'],
        ['uat', 'send/confinfo', 'NO_PROFILE'],
      ],
    );
  });
});
