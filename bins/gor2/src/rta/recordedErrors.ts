import type { AWSCloudWatchLogsQueryResult } from '@pagopa/go-aws/cloudwatch-logs/insights';

import type { RecordedError } from '../types/RecordedError.js';

/**
 * Turns a thrown value into what the recording keeps: name, message and code, the fields the engine reads to tell a
 * configuration error from an execution error. An `Error` written as JSON would lose all three.
 *
 * @param error - The thrown value
 * @returns The recordable error
 */
export function toRecordedError(error: unknown): RecordedError {
  if (!(error instanceof Error)) return { name: 'Error', message: String(error) };
  const code = (error as { readonly code?: unknown }).code;
  return { name: error.name, message: error.message, ...(typeof code === 'string' ? { code } : {}) };
}

/**
 * Rebuilds a recorded error as an `Error` with the same name, message and code, so the engine classifies it as it did
 * during the recorded run.
 *
 * @param recorded - The recorded error
 * @returns The error to throw or to report
 */
export function fromRecordedError(recorded: RecordedError): Error {
  const error = new Error(recorded.message);
  error.name = recorded.name;
  return recorded.code === undefined ? error : Object.assign(error, { code: recorded.code });
}

/**
 * Prepares a query answer for the recording: the errors of its failed reads become recordable.
 *
 * @param result - The answer of the reader
 * @returns The answer to write in the recording
 */
export function toRecordedResult(result: AWSCloudWatchLogsQueryResult): unknown {
  if (result.failedReads === undefined) return result;
  return {
    ...result,
    failedReads: result.failedReads.map((read) => ({ ...read, error: toRecordedError(read.error) })),
  };
}

/**
 * Rebuilds a recorded query answer: the errors of its failed reads become `Error` values again.
 *
 * @param recorded - The answer read from the recording
 * @returns The answer to give the engine
 */
export function fromRecordedResult(recorded: unknown): AWSCloudWatchLogsQueryResult {
  const result = recorded as AWSCloudWatchLogsQueryResult;
  const { failedReads } = recorded as {
    readonly failedReads?: ReadonlyArray<{ readonly logGroups: ReadonlyArray<string>; readonly error: RecordedError }>;
  };
  if (failedReads === undefined) return result;
  return { ...result, failedReads: failedReads.map((read) => ({ ...read, error: fromRecordedError(read.error) })) };
}
