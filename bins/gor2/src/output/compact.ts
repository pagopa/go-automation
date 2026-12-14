import { MAX_STDOUT_BYTES } from '../constants.js';

const MAX_LIST = 20;
const MAX_STRING = 240;
const ERROR_EXCERPT = 600;

/**
 * Shortens a value for stdout: long lists keep their first items and say how many are left, long strings are cut.
 *
 * @param value - Any JSON value
 * @returns The shortened value
 */
function shorten(value: unknown, maxList: number = MAX_LIST, maxString: number = MAX_STRING): unknown {
  if (typeof value === 'string') return value.length > maxString ? `${value.slice(0, maxString)}…` : value;
  if (Array.isArray(value)) {
    const head = value.slice(0, maxList).map((item) => shorten(item, maxList, maxString));
    return value.length > maxList ? [...head, `+${String(value.length - maxList)}`] : head;
  }
  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, shorten(child, maxList, maxString)]));
  }
  return value;
}

/**
 * Serializes a command result as one compact JSON line of at most 4 KB: a line that fits is printed as it is, otherwise
 * lists and strings are shortened harder until it fits, and as a last resort keeps only the top-level scalars and says the rest is in the run.
 *
 * @param value - The result
 * @returns The line, without newline
 */
export function compactLine(value: unknown): string {
  const whole = JSON.stringify(value);
  if (Buffer.byteLength(whole) <= MAX_STDOUT_BYTES) return whole;
  for (const [maxList, maxString] of [
    [MAX_LIST, MAX_STRING],
    [10, 160],
    [5, 100],
    [3, 60],
  ] as const) {
    const line = JSON.stringify(shorten(value, maxList, maxString));
    if (Buffer.byteLength(line) <= MAX_STDOUT_BYTES) return line;
  }
  const scalars =
    typeof value === 'object' && value !== null
      ? Object.fromEntries(Object.entries(value).filter(([, child]) => typeof child !== 'object' || child === null))
      : {};
  return JSON.stringify({ ...(shorten(scalars, 3, 60) as object), truncated: 'see the files of the run' });
}

/**
 * The useful part of an error: its message, cut; stack traces stay out.
 *
 * @param error - The error
 * @returns The excerpt
 */
export function errorExcerpt(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return message.length > ERROR_EXCERPT ? `${message.slice(0, ERROR_EXCERPT)}…` : message;
}
