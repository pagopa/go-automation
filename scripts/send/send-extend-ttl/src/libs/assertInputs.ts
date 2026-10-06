/**
 * Refusals that happen before any client is built.
 *
 * There is no production refusal here, and that is deliberate rather than an
 * omission: the monthly TTL extension **is** a production activity, which the
 * Confluence page states as a prerequisite and both of its commands carry as
 * `--envName prod`. A script that refused prod would not be able to do the job
 * it exists for. What guards it instead is that `--extend` is off by default,
 * honours `--dry-run`, and names the profile in the question it asks.
 */

import type { SendExtendTtlConfig } from '../types/index.js';

/**
 * Refuses a profile that does not belong to the account owning the table.
 *
 * `pn-PaperAddress` lives on core. Pointed at confinfo the run would not
 * answer differently, it would fail on every single request id with a table
 * that is not there, which reads like 835.000 missing shipments.
 *
 * @param config - Validated configuration
 * @throws Error naming the profile that was refused
 */
export function assertCoreProfile(config: SendExtendTtlConfig): void {
  if (!config.awsProfile.includes(config.accountsCore)) {
    throw new Error(
      `Profile '${config.awsProfile}' does not look like a '${config.accountsCore}' profile, ` +
        `and ${config.tableName} lives on that account.`,
    );
  }
}
