import type { RecordedError } from './RecordedError.js';
import type { RecordedQueryMethod } from './RecordedQueryMethod.js';

/** A Logs Insights read made while `rta` ran a runbook, with everything that decides its answer. */
export interface RecordedQuery {
  readonly occurrenceId: string;
  readonly method: RecordedQueryMethod;
  readonly scope: string;
  readonly identity: string;
  readonly logGroups: ReadonlyArray<string>;
  readonly query: string;
  readonly start: string;
  readonly end: string;
  readonly options: Readonly<Record<string, unknown>>;
  readonly result?: unknown;
  readonly error?: RecordedError;
}
