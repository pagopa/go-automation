/**
 * Send Extend Ttl - Main Logic Module
 *
 * Places a list of analogue shipments against the TTL window the monthly
 * procedure selects on, and — only when asked — moves those TTLs forward.
 *
 * **Read-only unless `--extend` is passed.** The check is what the procedure
 * runs first, and what it runs again afterwards to verify.
 *
 * Two things here are not in the reference. The selection window is computed
 * from today by the formula the page spells out, instead of being worked out
 * by hand and typed in. And every write is conditional on the TTL that was
 * read, because the new value is derived from the old one: run blindly twice,
 * a shipment gets two years and nothing afterwards can tell.
 */

import { DynamoDBQueryService } from '@pagopa/go-aws/dynamodb';
import { GOPathType } from '@pagopa/go-common/files';
import type { GOScript } from '@go-automation/go-script';

import { resolveCoreProfile } from './libs/assertInputs.js';
import { checkExpiry } from './libs/checkExpiry.js';
import { expiryWindowDays } from './libs/expiryWindow.js';
import { loadRequestIds } from './libs/loadRequestIds.js';
import {
  exportReport,
  hasBlocking,
  hasFailedWrites,
  renderCheck,
  renderSummary,
  renderWrites,
  reportPrefix,
} from './libs/reportRenderer.js';
import { runExtend } from './libs/runExtend.js';
import type { SendExtendTtlConfig } from './types/index.js';

/**
 * Main script execution function.
 *
 * @param script - The GOScript instance for logging and prompts
 */
export async function main(script: GOScript): Promise<void> {
  const config = await script.getConfiguration<SendExtendTtlConfig>();

  const profile = resolveCoreProfile(config);

  const shape = {
    tableName: config.tableName,
    partitionKey: config.tablePartitionKey,
    sortKey: config.tableSortKey,
    ttlAttribute: config.tableTtlAttribute,
  };

  const inputPath = script.paths.resolvePath(config.inputFile, GOPathType.INPUT);
  const { requestIds, duplicates } = await loadRequestIds(inputPath);

  const now = new Date();
  const windowDays = config.expiresDays ?? expiryWindowDays(now);
  script.logger.info(
    `${String(requestIds.length)} request id(s) against a ${String(windowDays)}-day window` +
      `${config.expiresDays === undefined ? ' computed from today' : ' given on the command line'}`,
  );

  const provider = script.aws.clients.getClientProvider(profile);
  const outcomes = await checkExpiry(new DynamoDBQueryService(provider.dynamoDB), shape, requestIds, windowDays, now);

  renderCheck(script, outcomes);
  renderSummary(script, outcomes, windowDays, duplicates);

  const prefix = reportPrefix(config.outputFile, now);
  const blocked = hasBlocking(outcomes, config.strictNotFound);

  if (!config.extend) {
    script.logger.info('Check only. Pass --extend to move the TTLs forward.');
    await exportReport(script, prefix, outcomes, []);
    if (blocked) process.exitCode = 1;
    return;
  }

  // Per request id, like the check: only a `to-extend` shipment is ever
  // planned, so a read that failed cannot become a write.
  let writes: Awaited<ReturnType<typeof runExtend>>;
  try {
    writes = await runExtend(script, config, shape, outcomes);
    if (writes !== undefined && writes.length > 0) renderWrites(script, writes);
  } catch (error) {
    // The check is already in hand: a refused prompt must not take it with it.
    await exportReport(script, prefix, outcomes, []);
    throw error;
  }
  await exportReport(script, prefix, outcomes, writes ?? []);

  if (writes === undefined || hasFailedWrites(writes) || blocked) process.exitCode = 1;
}
