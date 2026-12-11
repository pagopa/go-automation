import { parseAwsAccountDirectory } from '@pagopa/go-aws/profiles';
import { GOLogger } from '@pagopa/go-common/logging';

import { RunStore } from '../run/RunStore.js';
import { loadRuntime } from '../rta/loadRuntime.js';
import { OCCURRENCE_SCOPE } from '../rta/queryIdentity.js';
import { ReplayBook } from '../rta/ReplayBook.js';
import { ReplayLogsService } from '../rta/ReplayLogsService.js';
import { notReplayableReason, replaySucceeded } from '../rta/replayVerdicts.js';
import type { RecordedOccurrence } from '../types/RecordedOccurrence.js';
import type { RtaRecording } from '../types/RtaRecording.js';
import type { ReplayVerdict } from '../types/ReplayVerdict.js';
import type { RunbookRuntime } from '../types/RunbookRuntime.js';

const MATCH_OPTIONS = { includeIgnorable: false, includeIncomplete: false } as const;

/**
 * `replay`: compiles go-runbook and runs the current runbook again on the reads `rta` recorded, without AWS: every read
 * is answered by the recording with the same identity. An occurrence with a read left unanswered is `NO-EVIDENCE`,
 * apart from a miss and from a complete empty result.
 *
 * @param dir - The run folder
 * @param options - One event id, or every recorded occurrence
 * @returns The result printed on stdout: before and after for each occurrence
 */
export async function replayCommand(
  dir: string,
  options: { readonly event?: string },
): Promise<Record<string, unknown>> {
  const recording = await RunStore.readJson<RtaRecording>(dir, 'rta/recording.json');
  const selected = recording.occurrences.filter(
    (occurrence) => options.event === undefined || occurrence.event.id === options.event,
  );
  if (selected.length === 0) throw new Error('No recorded occurrence: run rta first, or check --event');
  const runtime = await loadRuntime();
  const withReads = new Set(recording.queries.map((query) => query.occurrenceId));
  const blocked = new Map(
    selected.flatMap((occurrence) => {
      const product = runtime.inventory.RUNBOOK_CATALOG.resolveByAlarmName(occurrence.alarmName)?.product;
      const withoutAccounts = recording.directory.length === 0 && product === runtime.common.RunbookProducts.SEND;
      const reason = notReplayableReason(occurrence, withReads, withoutAccounts);
      return reason === undefined ? [] : [[occurrence.event.id, reason] as const];
    }),
  );
  const replayable = selected.filter((occurrence) => !blocked.has(occurrence.event.id));
  const notReplayable = selected.flatMap(({ event, alarmName, row }) => {
    const reason = blocked.get(event.id);
    return reason === undefined ? [] : [{ event: event.id, alarm: alarmName, v1: row.runbook.status, reason }];
  });
  const results: Record<string, unknown>[] = [];
  for (const occurrence of replayable) results.push(await replayOccurrence(runtime, recording, occurrence));
  await RunStore.writeJson(dir, 'rta/replay.json', { results, notReplayable });
  const changed = results.filter((result) => result['changed'] === true).length;
  const noEvidence = results.filter((result) => (result['after'] as { v1: string }).v1 === 'NO-EVIDENCE').length;
  const failed = results.filter((result) => !replaySucceeded(result['after'] as ReplayVerdict)).length;
  const ok = results.length > 0 && failed === 0 && notReplayable.length === 0;
  return {
    ok,
    exitCode: ok ? 0 : 1,
    replayed: results.length,
    changed,
    noEvidence,
    failed,
    occurrences: results.map(({ missingReads: _missing, ...rest }) => rest),
    ...(notReplayable.length === 0 ? {} : { notReplayable }),
    file: 'rta/replay.json',
  };
}

async function replayOccurrence(
  runtime: RunbookRuntime,
  recording: RtaRecording,
  occurrence: RecordedOccurrence,
): Promise<Record<string, unknown>> {
  const { event, row } = occurrence;
  const book = new ReplayBook(
    recording.queries.filter((query) => query.occurrenceId === event.id),
    recording.sources.filter((source) => source.occurrenceId === event.id),
  );
  const registry = runtime.common.createTestServiceRegistry({
    cloudWatchLogs: new ReplayLogsService(book, OCCURRENCE_SCOPE),
  });
  const directory = parseAwsAccountDirectory(recording.directory);
  const logicalAccounts = [...new Set(directory.map((entry) => entry.logicalAccount))];
  const services =
    directory.length === 0
      ? registry
      : {
          ...registry,
          awsAccounts: new runtime.common.InMemoryAwsAccountsPort({
            directory,
            region: recording.region,
            occurrence: { accountId: event.awsAccountId, region: event.awsRegion },
            readers: Object.fromEntries(
              logicalAccounts.map((account) => [account, new ReplayLogsService(book, `account:${account}`)]),
            ),
          }),
        };
  let after: Record<string, unknown>;
  try {
    const output = await runtime.runtime.executeRunbookForOccurrence(
      { services, logger: new GOLogger() },
      {
        alarmName: occurrence.alarmName,
        firedAt: event.firedAt,
        awsAccountId: event.awsAccountId,
        region: event.awsRegion,
        awsProfiles: recording.profiles,
      },
    );
    const check = runtime.output.classifyRunbookOutcome(output);
    const comparison = runtime.watchtowerRunbook.matchAnalysis(
      output,
      check,
      occurrence.analysis,
      event.firedAt,
      MATCH_OPTIONS,
    );
    after = {
      v1: book.missing.length > 0 ? 'NO-EVIDENCE' : check.status,
      v2: comparison.status,
      codes: check.matchedKnownErrorCodes,
      ...(check.incompleteSources === undefined ? {} : { incompleteSources: check.incompleteSources }),
    };
  } catch (error: unknown) {
    after = { v1: 'EXECUTION-ERROR', error: error instanceof Error ? error.message.slice(0, 300) : String(error) };
  }
  const before = { v1: row.runbook.status, v2: row.comparison.status, codes: row.runbook.matchedKnownErrorCodes };
  return {
    event: event.id,
    alarm: occurrence.alarmName,
    firedAt: event.firedAt,
    before,
    after,
    changed: JSON.stringify(before) !== JSON.stringify({ v1: after['v1'], v2: after['v2'], codes: after['codes'] }),
    missingReads: book.missing,
  };
}
