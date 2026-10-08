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

import { AWS } from '@go-automation/go-common';
import type { Core } from '@go-automation/go-common';

import { extendTtls, planWrites } from './extendTtl.js';
import { ttlAsIso } from './expiryWindow.js';
import type { TableShape } from './checkExpiry.js';
import type { PlannedWrite } from './extendTtl.js';
import type { ExtendOutcome, SendExtendTtlConfig, ShipmentTtl } from '../types/index.js';

/** How many rows are shown before the count takes over. */
const SAMPLE_SIZE = 5;

/** Prints the rows the write would touch and what it would set them to. */
function renderPlan(script: Core.GOScript, writes: ReadonlyArray<PlannedWrite>, config: SendExtendTtlConfig): void {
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

/** Asks the operator, unless --yes was given. */
async function confirm(script: Core.GOScript, config: SendExtendTtlConfig, question: string): Promise<boolean> {
  if (config.yes) return true;

  // A dry run writes nothing, so where there is nobody to ask — a chain step,
  // CI — there is nothing to approve. Without this the preview was refused
  // exactly where a preview is most wanted.
  if (script.isDryRun && !script.environment.canPromptUser) {
    script.logger.info('Dry run with no terminal to ask: proceeding with the preview, which writes nothing.');
    return true;
  }

  // `!== true` matters: the prompt resolves to undefined when it is cancelled
  // with Ctrl+C, which is a refusal and not a yes.
  if ((await script.prompt.confirm(question, false)) !== true) {
    script.logger.warning('Operation cancelled by user. The check above still stands.');
    return false;
  }
  return true;
}

/**
 * Shows the plan, asks, and writes.
 *
 * @param script - The GOScript instance, for prompts and clients
 * @param config - Validated configuration
 * @param shape - Table and attribute names
 * @param outcomes - What the check concluded
 * @returns What the writes did, or undefined when the operator refused
 */
export async function runExtend(
  script: Core.GOScript,
  config: SendExtendTtlConfig,
  shape: TableShape,
  outcomes: ReadonlyArray<ShipmentTtl>,
): Promise<ReadonlyArray<ExtendOutcome> | undefined> {
  const writes = planWrites(outcomes, config.extensionDays, config.includeExpired);

  if (writes.length === 0) {
    script.logger.success('Nothing to extend: no shipment falls inside the window.');
    return [];
  }

  renderPlan(script, writes, config);

  if (config.forceUnconditional) {
    script.logger.warning(
      'force-unconditional: the write is not conditioned on the TTL that was read, so a second run on the ' +
        'same shipment adds the extension again and nothing afterwards can tell.',
    );
  }

  const forced = config.forceUnconditional ? ', unconditionally' : '';
  const what =
    `${String(writes.length)} row(s) of ${shape.tableName} on ${config.awsProfile}, ` +
    `adding ${String(config.extensionDays)} day(s) to each TTL${forced}`;

  const question = script.isDryRun
    ? `Dry run — nothing will be written. Would update ${what}. Continue?`
    : `WRITE ${what}?`;

  if (!(await confirm(script, config, question))) return undefined;

  if (script.isDryRun) {
    script.logger.warning('Dry run: no UpdateItem call was made.');
    return [];
  }

  const provider = script.aws.clients.getClientProvider(config.awsProfile);
  const service = new AWS.AWSDynamoDBService(provider.dynamoDB);

  return await extendTtls(script, service, shape, writes, config.forceUnconditional);
}
