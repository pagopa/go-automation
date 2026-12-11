import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { AccountLogGroup } from '../AccountLogGroup.js';
import { AWS_ACCOUNT_ENVIRONMENT_PARAM } from '../AWS_ACCOUNT_ENVIRONMENT_PARAM.js';
import {
  accountSelectionOf,
  isBlankLogGroup,
  isLogGroupValue,
  logGroupNameIn,
  resolveAccountLogGroup,
  supportedEnvironments,
} from '../accountLogGroups.js';
import { CORE, EXTRA } from './fixtures.js';

const EVERYWHERE: AccountLogGroup = { account: CORE, name: '/aws/ecs/svc' };
const BY_NAME: AccountLogGroup = { account: CORE, name: { prod: 'access-prod', uat: 'access-uat' } };
const BY_ACCOUNT: AccountLogGroup = { account: { prod: CORE, uat: EXTRA }, name: '/aws/ecs/moved' };

describe('account log groups', () => {
  it('resolves the account and the name of an environment, and nothing in an environment not listed', () => {
    assert.deepEqual(resolveAccountLogGroup(EVERYWHERE, 'dev'), { account: CORE, name: '/aws/ecs/svc' });
    assert.deepEqual(resolveAccountLogGroup(BY_NAME, 'uat'), { account: CORE, name: 'access-uat' });
    assert.deepEqual(resolveAccountLogGroup(BY_ACCOUNT, 'uat'), { account: EXTRA, name: '/aws/ecs/moved' });
    assert.strictEqual(resolveAccountLogGroup(BY_NAME, 'dev'), undefined);
  });

  it('lists the environments, and rejects an account and a name that list different ones', () => {
    assert.strictEqual(supportedEnvironments(EVERYWHERE), undefined);
    assert.deepEqual(supportedEnvironments(BY_NAME), ['prod', 'uat']);
    assert.throws(
      () => supportedEnvironments({ account: { prod: CORE }, name: { prod: 'a', uat: 'b' } }),
      /environments/,
    );
  });

  it('declares one environment selection with the environments every log group lists', () => {
    assert.strictEqual(accountSelectionOf('bare', ['/aws/ecs/svc']), undefined);
    assert.deepEqual(accountSelectionOf('read', [EVERYWHERE, BY_NAME]), {
      subject: 'read',
      accounts: [CORE],
      scope: 'environment',
      environments: ['prod', 'uat'],
      logGroups: [EVERYWHERE, BY_NAME],
    });
  });

  it('rejects a read that mixes bare names and accounts, or reads two accounts', () => {
    assert.throws(() => accountSelectionOf('mixed', ['/aws/ecs/svc', EVERYWHERE]), /mixes/);
    assert.throws(() => accountSelectionOf('two', [EVERYWHERE, BY_ACCOUNT]), /reads shop\/core and shop\/extra/);
    assert.throws(
      () => accountSelectionOf('disjoint', [BY_NAME, { account: CORE, name: { dev: 'x' } }]),
      /no common environment/,
    );
  });

  it('checks the names of a log group with or without its account', () => {
    assert.strictEqual(isBlankLogGroup(' '), true);
    assert.strictEqual(isBlankLogGroup({ account: CORE, name: { prod: 'a', uat: ' ' } }), true);
    assert.strictEqual(isBlankLogGroup(BY_NAME), false);
    assert.strictEqual(isLogGroupValue(BY_ACCOUNT), true);
    assert.strictEqual(isLogGroupValue({ account: CORE }), false);
    assert.strictEqual(isLogGroupValue(''), false);
  });

  it('writes the name of the execution environment, or the readable form without it', () => {
    assert.strictEqual(logGroupNameIn(BY_NAME, new Map([[AWS_ACCOUNT_ENVIRONMENT_PARAM, 'uat']])), 'access-uat');
    assert.strictEqual(logGroupNameIn(BY_NAME, new Map()), 'prod: access-prod, uat: access-uat');
    assert.strictEqual(logGroupNameIn('/aws/ecs/svc', new Map()), '/aws/ecs/svc');
  });
});
