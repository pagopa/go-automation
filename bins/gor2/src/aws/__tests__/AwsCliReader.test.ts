import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { AwsCliReader, awsCliArgs, lambdaConfigurationFields } from '../AwsCliReader.js';
import { AwsReadError } from '../AwsReadError.js';
import type { AwsCliExecFn } from '../../types/AwsCliExecFn.js';

function failingExec(stderr: string): AwsCliExecFn {
  return async () => {
    await Promise.resolve();
    throw Object.assign(new Error('exit 255'), { stderr });
  };
}

function answeringExec(stdout: string, calls: string[][]): AwsCliExecFn {
  return async (_file: string, args: ReadonlyArray<string>) => {
    await Promise.resolve();
    calls.push([...args]);
    return { stdout, stderr: '' };
  };
}

describe('AwsCliReader', () => {
  it('builds the arguments of an allowlisted read, with profile, region and JSON output last', () => {
    assert.deepEqual(
      awsCliArgs('logs', 'describe-log-groups', ['--log-group-name-prefix', '/aws/x'], 'p', 'eu-south-1'),
      [
        'logs',
        'describe-log-groups',
        '--log-group-name-prefix',
        '/aws/x',
        '--profile',
        'p',
        '--region',
        'eu-south-1',
        '--output',
        'json',
      ],
    );
  });

  it('refuses an operation off the list and any global override in the arguments', () => {
    assert.throws(() => awsCliArgs('lambda', 'invoke', [], 'p', 'r'), /allowlist/);
    assert.throws(() => awsCliArgs('logs', 'describe-log-groups', ['--profile', 'other'], 'p', 'r'), /Global/);
    assert.throws(() => awsCliArgs('logs', 'describe-log-groups', ['--endpoint-url=http://x'], 'p', 'r'), /Global/);
    assert.throws(() => awsCliArgs('logs', 'describe-log-groups', [], '', 'r'), /profile/);
  });

  it('keeps only the fixed fields of a Lambda configuration', async () => {
    const configuration = {
      FunctionName: 'pn-x',
      Runtime: 'nodejs22.x',
      Timeout: 29,
      Environment: { Variables: { SECRET: 'value' } },
      Role: 'arn:aws:iam::123456789012:role/x',
      LoggingConfig: { LogGroup: '/aws/lambda/pn-x' },
    };
    assert.deepEqual(lambdaConfigurationFields(configuration), {
      FunctionName: 'pn-x',
      Runtime: 'nodejs22.x',
      Timeout: 29,
      LogGroup: '/aws/lambda/pn-x',
    });
    const calls: string[][] = [];
    const read = await new AwsCliReader(answeringExec(JSON.stringify(configuration), calls)).read(
      'lambda',
      'get-function-configuration',
      ['--function-name', 'pn-x'],
      'p',
      'r',
    );
    assert.equal(JSON.stringify(read).includes('SECRET'), false);
    assert.equal(calls.length, 1);
  });

  it('classifies a failure as not found, denied or failed, without the CLI output', async () => {
    const reject = async (stderr: string): Promise<AwsReadError> => {
      try {
        await new AwsCliReader(failingExec(stderr)).read('lambda', 'get-function-configuration', [], 'p', 'r');
      } catch (error: unknown) {
        assert.ok(error instanceof AwsReadError);
        return error;
      }
      throw new Error('expected a failure');
    };
    assert.equal((await reject('An error occurred (ResourceNotFoundException) when calling')).kind, 'NOT_FOUND');
    assert.equal((await reject('An error occurred (AccessDeniedException) when calling')).kind, 'DENIED');
    const expired = await reject('Error loading SSO Token: Token has expired');
    assert.equal(expired.kind, 'ERROR');
    assert.match(expired.message, /aws sso login --profile p/);
    const other = await reject('An error occurred (ThrottlingException): secret detail');
    assert.equal(other.kind, 'ERROR');
    assert.doesNotMatch(other.message, /secret detail/);
  });
});
