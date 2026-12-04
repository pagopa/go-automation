/**
 * The write half: show the plan, ask, then write.
 *
 * The confirmation is asked **before** the dry run is considered, with
 * different wording, so `--dry-run` reports what a confirmed run would do
 * instead of being the way past the question.
 *
 * The question names the profile. This is the one script in the set whose
 * real job is on production, so "which account is this" is not something the
 * operator should have to reconstruct from scrollback.
 */

import { AWSDynamoDBService } from '@pagopa/go-aws/dynamodb';
import { type GOScript, confirmWriteWithProduction, resolveAwsProductionTargets } from '@go-automation/go-script';

import { resolveCoreProfile } from './assertInputs.js';
import { extendTtls, planWrites } from './extendTtl.js';
import { ttlAsIso } from './expiryWindow.js';
import type {
  ExtendOutcome,
  PlannedWrite,
  SelectionWindow,
  SendExtendTtlConfig,
  ShipmentTtl,
  TableShape,
} from '../types/index.js';

/** How many rows are shown before the count takes over. */
const SAMPLE_SIZE = 5;

/** Prints the rows the write would touch and what it would set them to. */
function renderPlan(script: GOScript, writes: ReadonlyArray<PlannedWrite>, config: SendExtendTtlConfig): void {
  const shipments = new Set(writes.map((write) => write.row.requestId)).size;

  script.logger.section('Planned writes');
  script.logger.warning(
    `${String(writes.length)} row(s) across ${String(shipments)} shipment(s), ` +
      `each TTL moved forward by ${String(config.extensionDays)} day(s) from the value it carries`,
  );

  for (const write of writes.slice(0, SAMPLE_SIZE)) {
    const moved = `${ttlAsIso(write.row.ttl)} → ${ttlAsIso(write.to)}`;
    script.logger.text(`    ${write.row.requestId} / ${write.row.addressType}: ${moved}`);
  }
  if (writes.length > SAMPLE_SIZE) {
    script.logger.text(`    … ${String(writes.length - SAMPLE_SIZE)} more`);
  }
}

/**
 * Asks the operator: the yes/no, which `--yes` answers, then on production the
 * typed profile, which nothing but the operator answers. No terminal on a real
 * write throws.
 */
async function confirm(
  script: GOScript,
  config: SendExtendTtlConfig,
  profile: string,
  question: string,
): Promise<boolean> {
  const approved = await confirmWriteWithProduction(script.prompt, script.logger, {
    question,
    targets: await resolveAwsProductionTargets(script.aws.clients, [profile]),
    assumeYes: config.yes,
    isDryRun: config.dryRun,
    canPromptUser: script.environment.canPromptUser,
  });

  if (!approved) script.logger.info('The check above still stands.');
  return approved;
}

/**
 * Shows the plan, asks, and writes.
 *
 * @param script - The GOScript instance, for prompts and clients
 * @param config - Validated configuration
 * @param shape - Table and attribute names
 * @param window - The window the check selected on
 * @param outcomes - What the check concluded
 * @returns What the writes did, or undefined when the operator refused
 */
export async function runExtend(
  script: GOScript,
  config: SendExtendTtlConfig,
  shape: TableShape,
  window: SelectionWindow,
  outcomes: ReadonlyArray<ShipmentTtl>,
): Promise<ReadonlyArray<ExtendOutcome> | undefined> {
  const profile = resolveCoreProfile(config);
  const writes = planWrites(outcomes, config.extensionDays, window, config.includeExpired);

  if (writes.length === 0) {
    script.logger.success('Nothing to extend: no shipment falls inside the window.');
    return [];
  }

  renderPlan(script, writes, config);

  if (config.forceUnconditional) {
    script.logger.warning(
      'force-unconditional: the write is not conditioned on the TTL that was read, so a TTL changed since ' +
        'the check is overwritten and nothing afterwards can tell.',
    );
  }

  const forced = config.forceUnconditional ? ', unconditionally' : '';
  const what =
    `${String(writes.length)} row(s) of ${shape.tableName} on ${profile}, ` +
    `adding ${String(config.extensionDays)} day(s) to each TTL${forced}`;

  const question = config.dryRun
    ? `Dry run — nothing will be written. Would update ${what}. Continue?`
    : `WRITE ${what}?`;

  if (!(await confirm(script, config, profile, question))) return undefined;

  if (config.dryRun) {
    script.logger.warning('Dry run: no UpdateItem call was made.');
    return [];
  }

  const provider = script.aws.clients.getClientProvider(profile);
  const service = new AWSDynamoDBService(provider.dynamoDB);

  return await extendTtls(script, service, shape, writes, config.forceUnconditional);
}
