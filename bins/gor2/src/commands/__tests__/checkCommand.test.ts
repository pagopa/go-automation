import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import * as path from 'node:path';

import { RunStore } from '../../run/RunStore.js';
import type { CodeModel } from '../../types/CodeModel.js';
import type { ProcessExecFn } from '../../types/ProcessExecFn.js';
import { checkCommand, excerpt } from '../checkCommand.js';

const CODE: CodeModel = {
  status: 'registered',
  key: 'pn-delivery-B2B-ApiGwAlarm',
  product: 'SEND',
  kind: 'APIGW',
  alarmNames: ['pn-delivery-B2B-ApiGwAlarm'],
  directory: 'packages/go-runbook/src/inventory/send/apigw/pn-delivery-B2B-ApiGwAlarm',
  files: [],
  knownErrors: [],
  resources: { logGroups: [], lambdas: [] },
};

async function run(code: CodeModel = CODE): Promise<string> {
  const dir = await realpath(await mkdtemp(path.join(tmpdir(), 'gor2-check-')));
  await RunStore.writeJson(dir, 'code.json', code);
  return dir;
}

function exec(failing: string, calls: string[][]): ProcessExecFn {
  return async (file, args) => {
    calls.push([file, ...args]);
    if (args.includes(failing)) {
      return Promise.reject(
        Object.assign(new Error('exit 1'), { stdout: 'ok line\n  1:1  error  Unexpected any\n', stderr: '' }),
      );
    }
    return Promise.resolve({ stdout: 'fine', stderr: '' });
  };
}

describe('checkCommand', () => {
  it('runs every step and reports only the lines of the failing one', async () => {
    const dir = await run();
    const calls: string[][] = [];
    const result = await checkCommand(dir, {
      full: false,
      exec: exec('eslint', calls),
      resolve: async () => Promise.resolve(CODE.key),
    });
    assert.strictEqual(result['ok'], false);
    assert.deepStrictEqual(result['passed'], ['build', 'tests', 'format', 'catalog']);
    assert.deepStrictEqual(result['failed'], [
      { name: 'lint', passed: false, excerpt: ['  1:1  error  Unexpected any'] },
    ]);
    const tests = calls.find((call) => call.includes('--test')) ?? [];
    assert.ok(tests.length > 4 && tests.slice(4).every((file) => file.includes('pn-delivery-B2B-ApiGwAlarm')));
    assert.match(await RunStore.readText(dir, 'checks/lint.log'), /Unexpected any/);
  });

  it('fails the catalog step when an alarm name resolves elsewhere or the runbook does not build', async () => {
    const dir = await run({ ...CODE, alarmNames: ['a', 'b'] });
    const resolve = async (alias: string): Promise<string | undefined> =>
      alias === 'a' ? Promise.resolve('other') : Promise.reject(new Error('downstream not declared'));
    const result = await checkCommand(dir, { full: false, exec: exec('none', []), resolve });
    assert.deepStrictEqual(result['failed'], [
      { name: 'catalog', passed: false, excerpt: ['a -> other', 'b: downstream not declared'] },
    ]);
  });

  it('after scaffold, fails when a value of the donor is left in the sources', async () => {
    const dir = await run();
    await RunStore.writeJson(dir, 'scaffold.json', {
      donor: 'd',
      key: CODE.key,
      directory: CODE.directory,
      files: [],
      aliases: CODE.alarmNames,
      donorValues: ['pn-delivery', 'pn-never-there'],
    });
    const result = await checkCommand(dir, {
      full: false,
      exec: exec('none', []),
      resolve: async () => Promise.resolve(CODE.key),
    });
    const failed = result['failed'] as ReadonlyArray<{
      readonly name: string;
      readonly excerpt: ReadonlyArray<string>;
    }>;
    assert.deepStrictEqual(
      failed.map((step) => step.name),
      ['donor'],
    );
    assert.ok(failed[0]?.excerpt.every((line) => line.endsWith(': pn-delivery')));
  });

  it('refuses a run without a registered runbook', async () => {
    const dir = await run({ ...CODE, status: 'absent' });
    await assert.rejects(
      checkCommand(dir, { full: false, exec: exec('none', []), resolve: async () => Promise.resolve(undefined) }),
      /scaffold it first/,
    );
  });

  it('keeps the tail of an output without error lines', () => {
    assert.deepStrictEqual(excerpt('a\nb\n'), ['a', 'b']);
  });
});
