import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { collectRunbookSteps } from '../../../engine/index.js';
import type { LogTarget } from '../../../toolkits/common/accounts/LogTarget.js';
import { isAccountLogGroup, resolveAccountLogGroup } from '../../../toolkits/common/accounts/accountLogGroups.js';
import { parseAwsLogicalAccount } from '../../../toolkits/common/accounts/parseAwsLogicalAccount.js';
import { SEND_ACCOUNTS } from '../../../toolkits/send/accounts/SEND_ACCOUNTS.js';
import { SEND_MANIFEST } from '../manifest.js';

interface LogReader {
  readonly id: string;
  requiredServices?(): ReadonlyArray<string>;
  logTargets?(): ReadonlyArray<LogTarget>;
}

const ENVIRONMENTS = ['prod', 'uat'] as const;

function logReadProblems(step: LogReader): ReadonlyArray<string> {
  if (step.requiredServices?.().includes('cloudWatchLogs') !== true) return [];
  const targets = step.logTargets?.() ?? [];
  if (targets.length === 0) return [`${step.id} reads CloudWatch Logs without declaring its log groups`];
  return targets.flatMap((target) => {
    if (!isAccountLogGroup(target.logGroup)) {
      return target.selection === undefined ? [`${step.id} reads ${target.logGroup} without an AWS account`] : [];
    }
    const logGroup = target.logGroup;
    return ENVIRONMENTS.flatMap((environment) => {
      const resolved = resolveAccountLogGroup(logGroup, environment);
      if (resolved === undefined) return [`${step.id} has no log group in ${environment}`];
      return resolved.account.startsWith('send/') ? [] : [`${step.id} reads ${resolved.account} in ${environment}`];
    });
  });
}

describe('SEND log accounts', () => {
  for (const registration of SEND_MANIFEST) {
    it(`${registration.key}: every log read names its AWS account`, () => {
      const steps = collectRunbookSteps(registration.build()) as ReadonlyArray<LogReader>;
      assert.deepEqual(steps.flatMap(logReadProblems), []);
    });
  }

  it('flags a hand-written reader that does not declare its log group', () => {
    assert.deepEqual(logReadProblems({ id: 'custom', requiredServices: () => ['cloudWatchLogs'] }), [
      'custom reads CloudWatch Logs without declaring its log groups',
    ]);
  });

  it('flags a bare name and a log group without its UAT name', () => {
    const reader: LogReader = {
      id: 'reader',
      requiredServices: () => ['cloudWatchLogs'],
      logTargets: () => [
        { logGroup: '/aws/ecs/pn-x' },
        { logGroup: { account: SEND_ACCOUNTS.core, name: { prod: 'access-prod' } } },
        { logGroup: { account: { prod: SEND_ACCOUNTS.core, uat: parseAwsLogicalAccount('interop/core') }, name: 'x' } },
      ],
    };
    assert.deepEqual(logReadProblems(reader), [
      'reader reads /aws/ecs/pn-x without an AWS account',
      'reader has no log group in uat',
      'reader reads interop/core in uat',
    ]);
  });
});
