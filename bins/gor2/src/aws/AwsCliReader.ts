import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

import { errorOutput } from '../output/errorOutput.js';
import type { AwsCliExecFn } from '../types/AwsCliExecFn.js';
import type { AwsReader } from '../types/AwsReader.js';
import { AwsReadError } from './AwsReadError.js';

const exec = promisify(execFile);
const TIMEOUT_MS = 60_000;
const MAX_BUFFER = 64 * 1024 * 1024;

/** The read-only operations gor2 may run with the AWS CLI, by service. */
const AWS_READ_OPERATIONS: Readonly<Record<string, ReadonlyArray<string>>> = {
  sts: ['get-caller-identity'],
  cloudwatch: ['describe-alarms', 'describe-alarm-history', 'get-metric-data', 'list-metrics'],
  logs: [
    'describe-log-groups',
    'describe-log-streams',
    'describe-query-definitions',
    'describe-metric-filters',
    'filter-log-events',
  ],
  elbv2: [
    'describe-load-balancers',
    'describe-load-balancer-attributes',
    'describe-target-groups',
    'describe-target-health',
  ],
  ecs: [
    'list-clusters',
    'describe-clusters',
    'list-services',
    'describe-services',
    'list-tasks',
    'describe-tasks',
    'describe-task-definition',
  ],
  batch: ['list-jobs', 'describe-jobs', 'describe-job-queues', 'describe-job-definitions'],
  cloudformation: ['describe-stacks', 'describe-stack-resources', 'list-stack-resources', 'get-template'],
  s3api: ['list-objects-v2', 'get-bucket-lifecycle-configuration'],
  lambda: ['get-function-configuration'],
  apigateway: ['get-rest-apis'],
  apigatewayv2: ['get-apis'],
};

const GLOBAL_FLAGS = [
  '--profile',
  '--region',
  '--endpoint-url',
  '--no-sign-request',
  '--debug',
  '--cli-input-json',
  '--cli-input-yaml',
  '--generate-cli-skeleton',
  '--output',
  '--query',
  '--no-paginate',
  '--cli-auto-prompt',
];
const LAMBDA_FIELDS = ['FunctionName', 'Runtime', 'Timeout', 'MemorySize', 'Handler', 'State', 'LastModified'] as const;
const DENIED = /AccessDenied|UnauthorizedOperation|not authorized|AuthorizationError/i;
const NOT_FOUND = /ResourceNotFoundException|NotFoundException|NoSuchEntity/;
const SSO = /SSO|Token has expired|ExpiredToken|UnauthorizedSSO|InvalidGrant/i;

/**
 * Builds the arguments of an allowlisted read, refusing operations off the list and any argument that would override
 * profile, region, endpoint or output.
 *
 * @param service - AWS CLI service
 * @param operation - Operation of the service
 * @param args - Operation arguments
 * @param profile - Profile to read with
 * @param region - Region to read in
 * @returns The CLI arguments
 */
export function awsCliArgs(
  service: string,
  operation: string,
  args: ReadonlyArray<string>,
  profile: string,
  region: string,
): string[] {
  if (AWS_READ_OPERATIONS[service]?.includes(operation) !== true) {
    throw new Error(`Not on the read-only allowlist: ${service} ${operation}`);
  }
  if (profile === '' || region === '' || profile.startsWith('-') || region.startsWith('-')) {
    throw new Error('A profile and a region are required');
  }
  const overrides = args.filter((arg) => GLOBAL_FLAGS.includes(arg.split('=')[0] ?? ''));
  if (overrides.length > 0)
    throw new Error(`Global AWS options are not allowed in the arguments: ${overrides.join(' ')}`);
  return [service, operation, ...args, '--profile', profile, '--region', region, '--output', 'json'];
}

/**
 * Keeps only the fixed fields of a Lambda configuration: environment variables and every other field stay out.
 *
 * @param configuration - Output of `lambda get-function-configuration`
 * @returns The fixed fields and the log group
 */
export function lambdaConfigurationFields(configuration: unknown): Record<string, unknown> {
  const source =
    typeof configuration === 'object' && configuration !== null ? (configuration as Record<string, unknown>) : {};
  const logging = source['LoggingConfig'];
  const logGroup =
    typeof logging === 'object' && logging !== null ? (logging as Record<string, unknown>)['LogGroup'] : undefined;
  return {
    ...Object.fromEntries(
      LAMBDA_FIELDS.flatMap((field) => (source[field] === undefined ? [] : [[field, source[field]]])),
    ),
    ...(logGroup === undefined ? {} : { LogGroup: logGroup }),
  };
}

/**
 * Read-only access to AWS through the CLI, for the reads go-aws does not offer. Failures are classified as not found,
 * denied or failed, and never carry the CLI output.
 */
export class AwsCliReader implements AwsReader {
  constructor(private readonly execFn: AwsCliExecFn = exec) {}

  /**
   * Runs an allowlisted read.
   *
   * @param service - AWS CLI service
   * @param operation - Operation of the service
   * @param args - Operation arguments
   * @param profile - Profile to read with
   * @param region - Region to read in
   * @returns The parsed JSON output; for a Lambda configuration only its fixed fields
   * @throws AwsReadError when the read fails
   */
  async read(
    service: string,
    operation: string,
    args: ReadonlyArray<string>,
    profile: string,
    region: string,
  ): Promise<unknown> {
    const commandArgs = awsCliArgs(service, operation, args, profile, region);
    let stdout: string;
    try {
      ({ stdout } = await this.execFn('aws', commandArgs, {
        timeout: TIMEOUT_MS,
        maxBuffer: MAX_BUFFER,
        env: { ...process.env, AWS_PAGER: '', AWS_CLI_AUTO_PROMPT: 'off' },
      }));
    } catch (error: unknown) {
      throw classify(error, service, operation, profile);
    }
    const parsed: unknown = stdout.trim() === '' ? {} : JSON.parse(stdout);
    return service === 'lambda' ? lambdaConfigurationFields(parsed) : parsed;
  }
}

function classify(error: unknown, service: string, operation: string, profile: string): AwsReadError {
  const stderr = errorOutput(error, 'stderr');
  const code = /\(([A-Za-z]+(?:Exception|Error|Denied|Operation)?)\)/.exec(stderr)?.[1];
  const label = `${service} ${operation} (${code ?? 'unknown'})`;
  if (NOT_FOUND.test(stderr)) return new AwsReadError(`Not found: ${label}`, 'NOT_FOUND');
  if (DENIED.test(stderr)) return new AwsReadError(`Denied: ${label}`, 'DENIED');
  if (SSO.test(stderr))
    return new AwsReadError(`AWS session expired for ${profile}: aws sso login --profile ${profile}`, 'ERROR');
  return new AwsReadError(`Failed: ${label}`, 'ERROR');
}
