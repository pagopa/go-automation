import type { RecordedOccurrence } from '../types/RecordedOccurrence.js';
import type { ReplayVerdict } from '../types/ReplayVerdict.js';

const FAILED: ReadonlySet<string> = new Set(['NO-EVIDENCE', 'EXECUTION-ERROR', 'CONFIG-ERROR']);

/**
 * Whether a replayed occurrence succeeded: a verdict with no evidence left unavailable. A failed execution, a read the
 * recording cannot answer, or a recorded read failure that left evidence unavailable is a failure; a saturated read
 * keeps its rows and is not.
 *
 * @param after - The replayed outcome
 * @returns True when the occurrence replayed successfully
 */
export function replaySucceeded(after: ReplayVerdict): boolean {
  return !FAILED.has(after.v1) && (after.incompleteSources?.['unavailable'] ?? 0) === 0;
}

/**
 * Why a recorded occurrence cannot be replayed: it failed before its first read, so nothing answers the runbook, or it
 * was recorded without the account directory while its runbook reads logical accounts.
 *
 * @param occurrence - The recorded occurrence
 * @param withReads - Ids of the occurrences with at least one recorded read
 * @param withoutAccounts - Whether the recording has no account directory and the runbook needs one
 * @returns The reason, or undefined when the occurrence can be replayed
 */
export function notReplayableReason(
  occurrence: RecordedOccurrence,
  withReads: ReadonlySet<string>,
  withoutAccounts: boolean,
): string | undefined {
  const status = occurrence.row.runbook.status;
  const readNothing =
    !withReads.has(occurrence.event.id) && (status === 'CONFIG-ERROR' || status === 'EXECUTION-ERROR');
  if (readNothing) return 'failed before its first read';
  if (withoutAccounts) return 'recorded without AWS accounts: run rta again with --aws-account-directory';
  return undefined;
}
