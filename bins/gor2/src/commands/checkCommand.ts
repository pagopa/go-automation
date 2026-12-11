import * as path from 'node:path';

import { listFiles } from '@pagopa/go-common/files';
import { GOBinaryFileImporter } from '@pagopa/go-common/importers';

import { REPO_ROOT } from '../constants.js';
import { errorOutput } from '../output/errorOutput.js';
import { RunStore } from '../run/RunStore.js';
import type { CheckResult } from '../types/CheckResult.js';
import type { CheckTarget } from '../types/CheckTarget.js';
import type { CodeModel } from '../types/CodeModel.js';
import type { ProcessExecFn } from '../types/ProcessExecFn.js';
import type { ProcessOutputFn } from '../types/ProcessOutputFn.js';
import type { ScaffoldRecord } from '../types/ScaffoldRecord.js';

const MANIFESTS = [
  'packages/go-runbook/src/inventory/send/manifest.ts',
  'packages/go-runbook/src/inventory/interop/manifest.ts',
];
const GO_RUNBOOK_SRC = path.join(REPO_ROOT, 'packages', 'go-runbook', 'src');
const TIMEOUT_MS = 600_000;
const MAX_BUFFER = 64 * 1024 * 1024;
const EXCERPT_LINES = 12;
const FAILURE_LINE = /error|✖|not ok|fail|warning|\[warn\]|expected|actual/i;

/** Resolves an alarm name in the catalog of the sources: the key of its runbook, or `undefined`. */
export type ResolveAliasFn = (alias: string) => Promise<string | undefined>;

/**
 * `check`: build of go-runbook, the tests of the runbook (all go-runbook tests with `full`), eslint and prettier on
 * its folder and on the manifests, the catalog resolving each of its alarm names to it and, after `scaffold`, no
 * service, log group or Lambda of the donor left in its sources. Steps run in parallel;
 * full logs go to `checks/` of the run, stdout carries only the lines of the failures.
 *
 * @param dir - The run folder
 * @param options - `full`, the command runner and the catalog resolver
 * @returns The result printed on stdout
 */
export async function checkCommand(
  dir: string,
  options: { readonly full: boolean; readonly exec: ProcessExecFn; readonly resolve: ResolveAliasFn },
): Promise<Record<string, unknown>> {
  const target = await checkTarget(dir);
  const folder = path.join(REPO_ROOT, target.directory);
  const tests = options.full ? await testsUnder(GO_RUNBOOK_SRC) : await testsUnder(folder);
  const run = async (name: string, file: string, args: ReadonlyArray<string>): Promise<CheckResult> =>
    runStep(dir, name, async () =>
      options.exec(file, args, { cwd: REPO_ROOT, timeout: TIMEOUT_MS, maxBuffer: MAX_BUFFER }),
    );
  const results = await Promise.all([
    run('build', 'pnpm', ['--filter=@pagopa/go-runbook', 'build']),
    tests.length === 0
      ? Promise.resolve<CheckResult>({ name: 'tests', passed: false, excerpt: [`no tests under ${target.directory}`] })
      : run('tests', process.execPath, ['--import', 'tsx/esm', '--test', ...tests]),
    run('lint', 'pnpm', ['exec', 'eslint', target.directory, ...MANIFESTS]),
    run('format', 'pnpm', ['exec', 'prettier', '--check', target.directory, ...MANIFESTS]),
    catalogStep(target, options.resolve),
    ...(target.donorValues.length === 0 ? [] : [donorStep(folder, target.donorValues)]),
  ]);
  const passed = results.every((result) => result.passed);
  await RunStore.writeJson(dir, 'checks.json', { checkedAt: new Date().toISOString(), full: options.full, results });
  return {
    ok: passed,
    key: target.key,
    tests: tests.length,
    passed: results.filter((result) => result.passed).map((result) => result.name),
    failed: results.filter((result) => !result.passed),
    ...(passed ? {} : { logs: 'checks/' }),
  };
}

/**
 * The runbook of the run: the one `scaffold` created, otherwise the registered one `open` found.
 *
 * @param dir - The run folder
 * @returns Key, folder and alarm names
 * @throws Error when the run has no registered runbook
 */
async function checkTarget(dir: string): Promise<CheckTarget> {
  if (await RunStore.has(dir, 'scaffold.json')) {
    const record = await RunStore.readJson<ScaffoldRecord>(dir, 'scaffold.json');
    return { key: record.key, directory: record.directory, aliases: record.aliases, donorValues: record.donorValues };
  }
  const code = await RunStore.readJson<CodeModel>(dir, 'code.json');
  if (code.status !== 'registered' || code.key === undefined || code.directory === undefined) {
    throw new Error('The run has no registered runbook: scaffold it first');
  }
  return { key: code.key, directory: code.directory, aliases: code.alarmNames, donorValues: [] };
}

async function testsUnder(root: string): Promise<ReadonlyArray<string>> {
  const files = await listFiles(root, { recursive: true, optional: true });
  return files.filter((file) => file.endsWith('.test.ts')).map((file) => path.join(root, file));
}

async function runStep(dir: string, name: string, step: ProcessOutputFn): Promise<CheckResult> {
  try {
    const { stdout, stderr } = await step();
    await RunStore.writeText(dir, `checks/${name}.log`, stdout + stderr);
    return { name, passed: true };
  } catch (error: unknown) {
    const output = `${errorOutput(error, 'stdout')}${errorOutput(error, 'stderr')}`;
    await RunStore.writeText(dir, `checks/${name}.log`, `${output}\n${error instanceof Error ? error.message : ''}`);
    return { name, passed: false, excerpt: excerpt(output) };
  }
}

async function donorStep(folder: string, donorValues: ReadonlyArray<string>): Promise<CheckResult> {
  const problems: string[] = [];
  for (const file of await listFiles(folder, { recursive: true, optional: true })) {
    if (file.includes('__tests__')) continue;
    const content =
      (await new GOBinaryFileImporter({ inputPath: path.join(folder, file) }).import())?.toString('utf8') ?? '';
    for (const value of donorValues) if (content.includes(value)) problems.push(`${file}: ${value}`);
  }
  return problems.length === 0 ? { name: 'donor', passed: true } : { name: 'donor', passed: false, excerpt: problems };
}

async function catalogStep(target: CheckTarget, resolve: ResolveAliasFn): Promise<CheckResult> {
  const problems: string[] = [];
  for (const alias of target.aliases) {
    try {
      const key = await resolve(alias);
      if (key !== target.key) problems.push(`${alias} -> ${key ?? 'no runbook'}`);
    } catch (error: unknown) {
      problems.push(`${alias}: ${error instanceof Error ? error.message : 'build failed'}`);
    }
  }
  return problems.length === 0
    ? { name: 'catalog', passed: true }
    : { name: 'catalog', passed: false, excerpt: problems };
}

/**
 * The lines of a failing output worth reading: those that look like errors, or the tail when none does.
 *
 * @param output - stdout and stderr of the step
 * @returns At most a dozen lines
 */
export function excerpt(output: string): ReadonlyArray<string> {
  const lines = output
    .split('\n')
    .map((line) => line.trimEnd())
    .filter((line) => line.trim() !== '');
  const relevant = lines.filter((line) => FAILURE_LINE.test(line) && !line.startsWith('npm warn'));
  return (relevant.length > 0 ? relevant : lines).slice(-EXCERPT_LINES);
}
