/** Runs the AWS CLI: `execFile` promisified, or a fake in the tests. */
export type AwsCliExecFn = (
  file: string,
  args: ReadonlyArray<string>,
  options: { readonly timeout: number; readonly maxBuffer: number; readonly env: NodeJS.ProcessEnv },
) => Promise<{ readonly stdout: string; readonly stderr: string }>;
