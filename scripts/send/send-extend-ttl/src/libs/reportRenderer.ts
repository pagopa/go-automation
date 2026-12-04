/**
 * Rendering, export and exit code.
 *
 * A shipment that is not due is not a failure: it is the answer the check was
 * asked for. What fails the run is not being able to answer — a read that was
 * refused, a request id the table does not hold — and, once writing, a row
 * that did not get written.
 */

import { createListExporter } from '@pagopa/go-common/exporters';
import { GOPathType } from '@pagopa/go-common/files';
import { omitUndefined } from '@pagopa/go-common/utils';
import type { GOScript } from '@go-automation/go-script';

import { ttlAsIso } from './expiryWindow.js';
import type { ExtendOutcome, ShipmentTtl, TtlStatus } from '../types/index.js';

/** Statuses that mean the run could not answer. */
const BLOCKING: ReadonlyArray<TtlStatus> = ['failed'];

/** Statuses that mean the table does not hold the shipment at all. */
const ABSENT: ReadonlyArray<TtlStatus> = ['not-found'];

/** How many request ids are listed before the report file takes over. */
const SAMPLE_SIZE = 10;

/** No outcome carries this status. */
const NONE: ReadonlyArray<ShipmentTtl> = [];

/** The outcomes by status, in one pass and in input order. */
function groupByStatus(outcomes: ReadonlyArray<ShipmentTtl>): ReadonlyMap<TtlStatus, ReadonlyArray<ShipmentTtl>> {
  const groups = new Map<TtlStatus, ShipmentTtl[]>();
  for (const outcome of outcomes) {
    const group = groups.get(outcome.status);
    if (group === undefined) groups.set(outcome.status, [outcome]);
    else group.push(outcome);
  }
  return groups;
}

/**
 * Prints what the check found, grouped by verdict.
 *
 * @param script - The GOScript instance
 * @param outcomes - One outcome per request id
 */
export function renderCheck(script: GOScript, outcomes: ReadonlyArray<ShipmentTtl>): void {
  script.logger.section('TTL check');
  const groups = groupByStatus(outcomes);

  for (const status of ['failed', 'not-found', 'expired', 'to-extend', 'not-due'] as const) {
    const matching = groups.get(status) ?? NONE;
    if (matching.length === 0) continue;

    const line = `${status}: ${String(matching.length)} request id(s)`;
    if (BLOCKING.includes(status)) script.logger.error(line);
    else if (status === 'expired') script.logger.warning(line);
    else script.logger.info(line);

    for (const outcome of matching.slice(0, SAMPLE_SIZE)) {
      script.logger.text(`    ${outcome.requestId}: ${outcome.detail}`);
    }
    if (matching.length > SAMPLE_SIZE) {
      script.logger.text(`    … ${String(matching.length - SAMPLE_SIZE)} more, in the report`);
    }
  }
}

/**
 * Prints the tally, including the window that selected it.
 *
 * @param script - The GOScript instance
 * @param outcomes - One outcome per request id
 * @param windowDays - The selection window used
 * @param duplicates - Repeats dropped from the input
 */
export function renderSummary(
  script: GOScript,
  outcomes: ReadonlyArray<ShipmentTtl>,
  windowDays: number,
  duplicates: number,
): void {
  script.logger.section('Summary');
  const groups = groupByStatus(outcomes);
  const count = (status: TtlStatus): number => groups.get(status)?.length ?? 0;

  script.logger.info(
    `${String(outcomes.length)} request id(s) against a ${String(windowDays)}-day window: ` +
      `${String(count('to-extend'))} to extend, ${String(count('not-due'))} not due, ` +
      `${String(count('expired'))} already expired, ` +
      `${String(count('not-found') + count('failed'))} needing attention`,
  );

  if (duplicates > 0) {
    // Worth saying rather than silently collapsing: each repeat would have
    // been a second extension on the same shipment.
    script.logger.warning(`${String(duplicates)} duplicate line(s) in the input were dropped`);
  }
}

/**
 * Prints what the writes did.
 *
 * @param script - The GOScript instance
 * @param outcomes - One outcome per written row
 */
export function renderWrites(script: GOScript, outcomes: ReadonlyArray<ExtendOutcome>): void {
  script.logger.section('Write results');

  const notExtended: ExtendOutcome[] = [];
  for (const outcome of outcomes) {
    if (outcome.status !== 'extended') notExtended.push(outcome);
  }
  script.logger.success(`${String(outcomes.length - notExtended.length)} row(s) extended`);

  for (const outcome of notExtended) {
    const line = `${outcome.requestId} / ${outcome.addressType}: ${outcome.status} — ${outcome.detail ?? 'no detail'}`;
    if (outcome.status === 'moved') {
      script.logger.warning(line);
    } else {
      script.logger.error(line);
    }
  }
}

/** Verdicts, one report file each: every request id lands in exactly one. */
const REPORT_STATUSES: ReadonlyArray<TtlStatus> = ['to-extend', 'not-due', 'not-found', 'expired', 'failed'];

/** Prefix of the report files when none is given: the run's output directory already carries the timestamp. */
const DEFAULT_REPORT_PREFIX = 'send-extend-ttl';

/**
 * Names the report files: the given prefix, or the default one.
 *
 * @param outputFile - Prefix given on the command line, if any
 * @returns The prefix the five report files share
 */
export function reportPrefix(outputFile?: string): string {
  return outputFile === undefined ? DEFAULT_REPORT_PREFIX : outputFile.replace(/\.json$/, '');
}

/** Maps one outcome to its report row, with what was written to each of its rows. */
function toReportRow(outcome: ShipmentTtl, written: ReadonlyMap<string, ExtendOutcome>): Record<string, unknown> {
  return {
    requestId: outcome.requestId,
    status: outcome.status,
    detail: outcome.detail,
    daysRemaining: outcome.daysRemaining,
    earliestTtl: outcome.earliestTtl,
    earliestTtlIso: outcome.earliestTtl === undefined ? undefined : ttlAsIso(outcome.earliestTtl),
    rows: outcome.rows.map((row) => ({
      addressType: row.addressType,
      ttl: row.ttl,
      ttlIso: ttlAsIso(row.ttl),
      ...omitUndefined({ write: written.get(`${row.requestId}\u0000${row.addressType}`)?.status }),
    })),
  };
}

/**
 * Writes the report: one JSON file per verdict, each written even when empty,
 * so the absence of a file never has to be interpreted.
 *
 * @param script - The GOScript instance
 * @param prefix - Shared prefix of the files, see {@link reportPrefix}
 * @param outcomes - One outcome per request id
 * @param writes - What the writes did, when there were any
 * @returns The paths written
 */
export async function exportReport(
  script: GOScript,
  prefix: string,
  outcomes: ReadonlyArray<ShipmentTtl>,
  writes: ReadonlyArray<ExtendOutcome>,
): Promise<ReadonlyArray<string>> {
  const written = new Map(writes.map((write) => [`${write.requestId}\u0000${write.addressType}`, write]));
  const groups = groupByStatus(outcomes);
  const paths: string[] = [];

  script.logger.section('Report');
  for (const status of REPORT_STATUSES) {
    const rows = (groups.get(status) ?? NONE).map((outcome) => toReportRow(outcome, written));
    const outputPath = script.paths.resolvePath(`${prefix}-${status}.json`, GOPathType.OUTPUT);

    await createListExporter({ outputPath, format: 'json' }).export(rows);
    script.logger.success(`${status}: ${String(rows.length)} → ${outputPath}`);
    paths.push(outputPath);
  }

  return paths;
}

/**
 * Whether the check could not answer for some request id.
 *
 * `not-found` is not one of those answers by default, and that is the point:
 * the procedure hands the operator a CSV and this script reads it directly
 * rather than filtering a header row it might guess wrong about, so the header
 * comes back `not-found` on every single run. Failing on it made the
 * documented happy path exit 1. `--strict-not-found` is for the operator who
 * knows every id in the file should be on the table.
 *
 * @param outcomes - One outcome per request id
 * @param strictNotFound - Whether an absent request id counts as a failure
 * @returns Whether any outcome is blocking
 */
export function hasBlocking(outcomes: ReadonlyArray<ShipmentTtl>, strictNotFound: boolean): boolean {
  const blocking = strictNotFound ? [...BLOCKING, ...ABSENT] : BLOCKING;

  return outcomes.some((outcome) => blocking.includes(outcome.status));
}

/**
 * Whether any planned write failed with an error.
 *
 * `moved` is not a failure: the compare-and-set guard fired because the TTL
 * was already changed (likely a second run), which is information, not an
 * error. `--force-unconditional` is the opt-out for the operator who knows
 * why the TTL moved and wants to overwrite it.
 *
 * @param writes - What the writes did
 * @returns Whether any write errored out
 */
export function hasFailedWrites(writes: ReadonlyArray<ExtendOutcome>): boolean {
  return writes.some((write) => write.status === 'failed');
}
