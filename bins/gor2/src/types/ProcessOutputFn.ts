/** Runs one step of `check` and gives its output. */
export type ProcessOutputFn = () => Promise<{ readonly stdout: string; readonly stderr: string }>;
