import { gunzipSync } from 'node:zlib';

import type { AlbErrorRow } from '../types/AlbErrorRow.js';

const FIELDS = /"(?:\\.|[^"\\])*"|\S+/g;
const STATUS = /^\d{3}$/;
const MIN_FIELDS = 26;
const MAX_OUTPUT = 64 * 1024 * 1024;

/**
 * Parses one ALB access-log line, keeping it only when its ELB status is at least the minimum.
 *
 * @param line - A log line
 * @param minimumStatus - Lowest ELB status kept
 * @returns The row, or `undefined`
 */
export function parseAlbError(line: string, minimumStatus: number): AlbErrorRow | undefined {
  const fields = line.match(FIELDS) ?? [];
  const status = fields[8] ?? '';
  if (fields.length < MIN_FIELDS || !STATUS.test(status) || Number(status) < minimumStatus) return undefined;
  const value = (index: number): string => unquote(fields[index] ?? '');
  const [method = '', target = ''] = value(12).split(' ');
  return {
    timestamp: value(1),
    elbStatus: status,
    targetStatus: value(9),
    targetProcessingTime: value(6),
    method,
    path: pathOf(target),
    traceId: value(17),
    actions: value(22),
    errorReason: value(24),
  };
}

/**
 * Summarizes the errors of a downloaded ALB log: matches by status and the first rows.
 *
 * @param content - The file, gzip or plain
 * @param gzipped - Whether it is gzip
 * @param minimumStatus - Lowest ELB status kept (400–599)
 * @param maxRows - Rows kept (1–200)
 * @returns Counts and rows
 */
export function albErrors(
  content: Buffer,
  gzipped: boolean,
  minimumStatus: number,
  maxRows: number,
): { readonly matches: number; readonly statuses: Record<string, number>; readonly rows: AlbErrorRow[] } {
  if (!Number.isInteger(minimumStatus) || minimumStatus < 400 || minimumStatus > 599) {
    throw new Error('--min-status must be 400..599');
  }
  if (!Number.isInteger(maxRows) || maxRows < 1 || maxRows > 200) throw new Error('--max-rows must be 1..200');
  const text = (gzipped ? gunzipSync(content, { maxOutputLength: MAX_OUTPUT }) : content).toString('utf8');
  const statuses: Record<string, number> = {};
  const rows: AlbErrorRow[] = [];
  let matches = 0;
  for (const line of text.split('\n')) {
    const row = parseAlbError(line, minimumStatus);
    if (row === undefined) continue;
    matches += 1;
    statuses[row.elbStatus] = (statuses[row.elbStatus] ?? 0) + 1;
    if (rows.length < maxRows) rows.push(row);
  }
  return { matches, statuses, rows };
}

function unquote(value: string): string {
  return value.startsWith('"') ? value.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, '\\') : value;
}

function pathOf(target: string): string {
  try {
    return new URL(target).pathname;
  } catch {
    return '(unparseable path)';
  }
}
