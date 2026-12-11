/**
 * The text a child process wrote before failing, from the error `execFile` throws.
 *
 * @param error - The caught error
 * @param stream - `stdout` or `stderr`
 * @returns The text, empty when there is none
 */
export function errorOutput(error: unknown, stream: 'stdout' | 'stderr'): string {
  if (typeof error !== 'object' || error === null || !(stream in error)) return '';
  const value: unknown = (error as Record<string, unknown>)[stream];
  if (typeof value === 'string') return value;
  return Buffer.isBuffer(value) ? value.toString('utf8') : '';
}
