import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

import { REPO_ROOT } from '../constants.js';
import type { RunbookRuntime } from '../types/RunbookRuntime.js';
import { errorOutput } from '../output/errorOutput.js';

const exec = promisify(execFile);
const BUILD_TIMEOUT_MS = 600_000;
const ERROR_LINES = 12;

/**
 * Compiles go-runbook, then loads the runbook runtime and the go-watchtower-runbook library. Nothing of go-runbook may
 * be loaded before: a module loaded once is never reloaded, and the execution would run the previous build.
 *
 * @returns The loaded modules
 * @throws Error with the first compiler errors when the build fails
 */
export async function loadRuntime(): Promise<RunbookRuntime> {
  try {
    await exec(
      'pnpm',
      ['--filter', '@pagopa/go-runbook', '--filter', '@go-automation/go-watchtower-runbook', 'build'],
      {
        cwd: REPO_ROOT,
        timeout: BUILD_TIMEOUT_MS,
        maxBuffer: 16 * 1024 * 1024,
      },
    );
  } catch (error: unknown) {
    const output = `${errorOutput(error, 'stdout')}
${errorOutput(error, 'stderr')}`;
    const lines = output
      .split('\n')
      .filter((line) => /error TS\d+/.test(line))
      .slice(0, ERROR_LINES);
    throw new Error(`go-runbook or go-watchtower-runbook build failed:\n${lines.join('\n') || output.slice(-800)}`, {
      cause: error,
    });
  }
  const [watchtowerRunbook, runtime, engine, common, output, inventory] = await Promise.all([
    import('@go-automation/go-watchtower-runbook'),
    import('@pagopa/go-runbook/runtime'),
    import('@pagopa/go-runbook'),
    import('@pagopa/go-runbook/toolkits/common'),
    import('@pagopa/go-runbook/output'),
    import('@pagopa/go-runbook/inventory'),
  ]);
  return { watchtowerRunbook, runtime, engine, common, output, inventory };
}
