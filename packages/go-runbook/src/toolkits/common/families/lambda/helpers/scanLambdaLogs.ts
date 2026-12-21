import { omitUndefined } from '@pagopa/go-common/utils';
import { readRowField } from '@pagopa/go-aws/cloudwatch-logs/insights';

import type { LambdaErrorCategory } from '../types/LambdaErrorCategory.js';
import { extractLambdaRequestId } from './extractLambdaRequestId.js';
import { parseLambdaReportLine } from './parseLambdaReportLine.js';
import type { LambdaReportInfo } from './parseLambdaReportLine.js';
import { classifyLambdaError } from './classifyLambdaError.js';
import type { CloudWatchLogsRows } from '../../../steps/aws/cloudwatch-logs/CloudWatchLogsRows.js';

/** Outcome of scanning a Lambda error-query result set. */
export interface LambdaErrorScan {
  /** Number of rows returned by the error scan. */
  readonly errorCount: number;
  /** Representative error message; explicit runtime failures may be in another row. */
  readonly message: string;
  /** Category across all rows for explicit runtime failures, otherwise from the representative message. */
  readonly category: LambdaErrorCategory;
  /** Lambda requestId, when extractable. */
  readonly requestId?: string;
  /** Parsed REPORT line, when present in the rows. */
  readonly report?: LambdaReportInfo;
}

// A Lambda with JSON logs writes its runtime lines as `platform.*` records.
const PLATFORM_LINE_RE = /^\{[^{}]*"type"\s*:\s*"platform\./;

function isRuntimeLine(message: string): boolean {
  const trimmed = message.trim();
  return /^(START|END|REPORT)\b/.test(trimmed) || PLATFORM_LINE_RE.test(trimmed);
}

/**
 * Returns the first non-empty CloudWatch Logs Insights `@requestId` field
 * across the rows. This field is reliably populated for Lambda log groups and
 * is preferred over parsing the message text.
 */
function firstRequestIdField(rows: CloudWatchLogsRows): string | undefined {
  for (const row of rows) {
    const value = (readRowField(row, '@requestId') ?? '').trim();
    if (value !== '') return value;
  }
  return undefined;
}

/**
 * Scans the rows produced by the Lambda error query and extracts the
 * representative error, the requestId, the parsed REPORT line and the
 * classified category. Explicit runtime failures in any row take precedence
 * over a separate application error; a saturated REPORT alone remains a
 * last-resort OOM signal.
 *
 * The representative message prefers a real error line over the runtime
 * `START`/`END`/`REPORT` lines, but falls back to the `REPORT` line (e.g.
 * a bare `Status: timeout`) when no application error line is present.
 *
 * @param rows - CloudWatch Logs Insights result rows
 * @param downstreamSignatures - Product signatures of a failed downstream call, used only by `category`
 * @returns The scan result, or `undefined` when there are no rows
 */
export function scanLambdaLogs(
  rows: CloudWatchLogsRows,
  downstreamSignatures: ReadonlyArray<RegExp>,
): LambdaErrorScan | undefined {
  if (rows.length === 0) return undefined;

  const messages = rows.map((row) => (readRowField(row, '@message') ?? '').trim()).filter((message) => message !== '');

  let report: LambdaReportInfo | undefined;
  // Prefer the reliable @requestId Logs Insights field; fall back to parsing
  // the message text (RequestId: forms and the tab-separated application line).
  let requestId = firstRequestIdField(rows);
  for (const message of messages) {
    report ??= parseLambdaReportLine(message);
    requestId ??= extractLambdaRequestId(message);
  }

  const reportMessage = messages.find((message) => parseLambdaReportLine(message) !== undefined);
  const representative = messages.find((message) => !isRuntimeLine(message)) ?? reportMessage ?? messages[0] ?? '';
  let explicitRuntimeCategory: 'timeout' | 'out-of-memory' | undefined;
  for (const message of messages) {
    const rowCategory = classifyLambdaError(message, downstreamSignatures);
    if (rowCategory === 'timeout') {
      explicitRuntimeCategory = 'timeout';
      break;
    }
    if (rowCategory === 'out-of-memory') explicitRuntimeCategory = 'out-of-memory';
  }
  const category = explicitRuntimeCategory ?? classifyLambdaError(representative, downstreamSignatures, report);

  return {
    errorCount: rows.length,
    message: representative,
    category,
    ...omitUndefined({ requestId, report }),
  };
}
