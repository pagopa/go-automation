import { execFile } from 'node:child_process';
import { parseArgs, promisify } from 'node:util';

import {
  albErrorsCommand,
  awsObjectCommand,
  awsOptions,
  awsQueryCommand,
  awsReadCommand,
  verifyAwsCommand,
} from './commands/awsCommands.js';
import { CLI_OPTIONS } from './cliOptions.js';
import { openRunbook } from './commands/openRunbook.js';
import { diffCommand, patchCommand, publishCommand } from './commands/confluenceCommands.js';
import { preflight } from './commands/preflight.js';
import { replayCommand } from './commands/replayCommand.js';
import { rtaCommand } from './commands/rtaCommand.js';
import { checkCommand } from './commands/checkCommand.js';
import { scaffoldCommand } from './commands/scaffoldCommand.js';
import { showRun } from './commands/showRun.js';
import { watchtowerCommand } from './commands/watchtowerCommand.js';
import { yamlChangelogCommand, yamlCheckCommand } from './commands/yamlCommands.js';
import { ConfluenceClient } from './confluence/ConfluenceClient.js';
import { DEFAULT_GO_RUNBOOKS_DIR, RUNS_ROOT } from './constants.js';
import { GoRunbooksCheckout } from './goRunbooks/GoRunbooksCheckout.js';
import { compactLine, errorExcerpt } from './output/compact.js';
import { RunStore } from './run/RunStore.js';
import { SCAFFOLD_FLAGS } from './scaffold/familyRules.js';
import { resolveAlias } from './scaffold/inventory.js';
import type { AccountOptions } from './types/AccountOptions.js';
import type { AwsOptions } from './types/AwsOptions.js';

const USAGE = [
  'gor2 preflight [--online]',
  'gor2 open <url|path> [--local]',
  'gor2 show <view> [--run <id>] [--max <chars>]',
  'gor2 watchtower [--run <id>] [--events N] [--census]',
  'gor2 verify-aws [--run <id>] --aws-profiles a,b [--region r] [--aws-account-directory …]',
  'gor2 aws-read --service s --operation o [--args JSON] --aws-profiles p [--region r]',
  'gor2 aws-query --log-group g [--log-group g2] --query Q --start ISO --end ISO --aws-profiles p [--region r]',
  'gor2 aws-object --bucket b --key k --aws-profiles p [--region r]',
  'gor2 alb-errors --file aws/object-….gz [--min-status 500] [--max-rows 20]',
  'gor2 rta [--run <id>] --aws-profiles a,b [--days 14] [--max-occurrences 5] [--env name] [--aws-account-directory …]',
  'gor2 replay [--run <id>] [--event <id>]',
  'gor2 patch [--run <id>] [--plan plan.json] [--aws-profiles a,b]',
  'gor2 diff [--run <id>]',
  'gor2 publish [--run <id>] --confirm <hash>',
  'gor2 yaml-changelog [--run <id>] --message "…"',
  'gor2 yaml-check [--run <id>] [--all]',
  'gor2 check [--run <id>] [--full]',
  'gor2 scaffold [--run <id>] [--from <key> --key <new> --service|--lambda|--pod-app … --dry-run]',
].join(' | ');

async function run(argv: ReadonlyArray<string>): Promise<Record<string, unknown>> {
  const { positionals, values } = parseArgs({
    args: [...argv],
    allowPositionals: true,
    options: CLI_OPTIONS,
  });
  const [command, argument] = positionals;
  const runDir = async (): Promise<string> => new RunStore(RUNS_ROOT).resolve(values.run);
  const aws = (): AwsOptions => awsOptions(values['aws-profiles'], values.region);
  switch (command) {
    case 'preflight':
      return preflight(process.env, values.online);
    case 'open':
      if (argument === undefined) throw new Error('open needs a Confluence URL, a go-runbooks URL or a YAML path');
      return openRunbook(argument, { local: values.local }, { env: process.env, now: new Date() });
    case 'show': {
      if (argument === undefined) throw new Error('show needs a view');
      return showRun(await runDir(), argument, values.max === undefined ? undefined : Number(values.max));
    }
    case 'watchtower':
      return watchtowerCommand(await runDir(), { events: Number(values.events), census: values.census }, process.env);
    case 'verify-aws':
      return verifyAwsCommand(await runDir(), aws(), accountOptions(values));
    case 'aws-read':
      return awsReadCommand(await runDir(), {
        service: values.service,
        operation: values.operation,
        args: values.args,
        options: aws(),
      });
    case 'aws-query':
      return awsQueryCommand(await runDir(), {
        logGroups: values['log-group'],
        query: values.query,
        ...(values.start === undefined ? {} : { start: values.start }),
        ...(values.end === undefined ? {} : { end: values.end }),
        options: aws(),
      });
    case 'aws-object':
      return awsObjectCommand(await runDir(), { bucket: values.bucket, key: values.key, options: aws() });
    case 'alb-errors':
      return albErrorsCommand(await runDir(), {
        file: values.file,
        minimumStatus: Number(values['min-status']),
        maxRows: Number(values['max-rows']),
      });
    case 'rta':
      return rtaCommand(
        await runDir(),
        {
          aws: aws(),
          accounts: accountOptions(values),
          days: Number(values.days),
          max: Number(values['max-occurrences']),
          ...(values.env === undefined ? {} : { environment: values.env }),
        },
        process.env,
        new Date(),
      );
    case 'patch':
      return patchCommand(
        await runDir(),
        { plan: values.plan, profiles: list(values['aws-profiles']) },
        ConfluenceClient.fromEnv(process.env),
        new Date(),
      );
    case 'diff': {
      const { summary, text } = await diffCommand(await runDir(), goRunbooksCheckout());
      return { ...summary, fullText: text };
    }
    case 'publish':
      return publishCommand(
        await runDir(),
        values.confirm,
        ConfluenceClient.fromEnv(process.env),
        goRunbooksCheckout(),
        new Date(),
      );
    case 'yaml-changelog':
      return yamlChangelogCommand(
        await runDir(),
        values.message,
        goRunbooksCheckout(),
        ConfluenceClient.fromEnv(process.env),
        new Date(),
      );
    case 'yaml-check':
      return yamlCheckCommand(await runDir(), goRunbooksCheckout(), values.all);
    case 'check':
      return checkCommand(await runDir(), { full: values.full, exec: promisify(execFile), resolve: resolveAlias });
    case 'scaffold':
      return scaffoldCommand(await runDir(), scaffoldValues(values), process.env);
    case 'replay':
      return replayCommand(await runDir(), values.event === undefined ? {} : { event: values.event });
    default:
      throw new Error(USAGE);
  }
}

function scaffoldValues(values: Readonly<Record<string, unknown>>): Record<string, string> {
  const names = ['from', 'confluence-url', ...SCAFFOLD_FLAGS];
  const picked: Record<string, string> = {};
  for (const name of names) {
    const value = values[name];
    if (typeof value === 'string' && value !== '') picked[name] = value;
  }
  if (typeof values['key'] === 'string' && values['key'] !== '') picked['key'] = values['key'];
  const logGroups = values['log-group'];
  if (Array.isArray(logGroups) && typeof logGroups[0] === 'string') picked['log-group'] = logGroups[0];
  if (values['dry-run'] === true) picked['dry-run'] = 'true';
  return picked;
}

function list(value: string | undefined): string[] {
  return (value ?? '')
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry !== '');
}

function accountOptions(values: {
  readonly 'aws-account-directory'?: string | undefined;
  readonly 'aws-account-binding'?: string | undefined;
  readonly 'aws-account-permission-sets'?: string | undefined;
}): AccountOptions {
  const binding = values['aws-account-binding'] ?? process.env['AWS_ACCOUNT_BINDING'];
  return {
    directory: list(values['aws-account-directory'] ?? process.env['AWS_ACCOUNT_DIRECTORY']),
    ...(binding === undefined || binding === '' ? {} : { binding }),
    permissionSets: list(values['aws-account-permission-sets'] ?? process.env['AWS_ACCOUNT_PERMISSION_SETS']),
  };
}

function goRunbooksCheckout(): GoRunbooksCheckout {
  return new GoRunbooksCheckout(process.env['GO_RUNBOOKS_DIR'] ?? DEFAULT_GO_RUNBOOKS_DIR);
}

try {
  const { fullText, exitCode, ...result } = await run(process.argv.slice(2));
  process.stdout.write(`${compactLine(result)}\n`);
  if (typeof exitCode === 'number') process.exitCode = exitCode;
  if (typeof fullText === 'string') process.stdout.write(`${fullText}\n`);
} catch (error) {
  process.stdout.write(`${compactLine({ ok: false, error: errorExcerpt(error) })}\n`);
  process.exitCode = 1;
}
