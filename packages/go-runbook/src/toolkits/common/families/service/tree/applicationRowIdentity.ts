import { readRowField } from '@pagopa/go-aws/cloudwatch-logs/insights';
import type { CloudWatchLogsRow } from '../../../steps/aws/cloudwatch-logs/CloudWatchLogsRow.js';

/**
 * The identity of an application log row across reads with different projections: its time, trace id and message,
 * taken from the fields of the row or from the JSON event in `@message`. `@ptr` is only the last resort, for a row
 * without time or message: two queries may return the same event with two different pointers.
 *
 * @param row - Logs Insights row
 * @returns The identity
 *
 * @example
 * ```typescript
 * const held = new Set(scanRows.map(applicationRowIdentity));
 * const others = traceRows.filter((row) => !held.has(applicationRowIdentity(row)));
 * ```
 */
export function applicationRowIdentity(row: unknown): string {
  if (!Array.isArray(row)) return String(row);
  const fields = row as CloudWatchLogsRow;
  const raw = readRowField(fields, '@message') ?? '';
  const time = readRowField(fields, '@timestamp') ?? '';
  let message = readRowField(fields, 'message');
  let traceId = (readRowField(fields, 'trace_id') ?? '').trim();
  if (message === undefined || traceId === '') {
    const event = parseEvent(raw);
    message ??= textOf(event['message']) ?? raw;
    if (traceId === '') traceId = (textOf(event['trace_id']) ?? '').trim();
  }
  const pointer = readRowField(fields, '@ptr') ?? '';
  if ((time === '' || message === '') && pointer !== '') return pointer;
  // Without a trace id the message may not tell two requests apart: the whole event does.
  return [time, traceId, traceId === '' && raw !== '' ? raw : message].join('\u0001');
}

/** The JSON event of a row, or an empty one when the row is plain text. */
function parseEvent(raw: string): Readonly<Record<string, unknown>> {
  if (!raw.startsWith('{')) return {};
  try {
    return JSON.parse(raw) as Readonly<Record<string, unknown>>; // Safe: a JSON text that starts with `{` is an object
  } catch {
    return {};
  }
}

function textOf(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}
