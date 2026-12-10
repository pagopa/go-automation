/** Runs a command to completion: `execFile` promisified, or a fake in the tests. */
export type ProcessExecFn = (
  file: string,
  args: ReadonlyArray<string>,
  options: { readonly cwd: string; readonly timeout: number; readonly maxBuffer: number },
) => Promise<{ readonly stdout: string; readonly stderr: string }>;
