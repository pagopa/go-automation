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

import { parseAwsProfileEntries } from '@pagopa/go-aws/profiles';

import type { SendExtendTtlConfig } from '../types/index.js';

/**
 * The run's only profile, refused unless it belongs to the account owning the table.
 *
 * `pn-PaperAddress` lives on core. Pointed at confinfo the run would not
 * answer differently, it would fail on every single request id with a table
 * that is not there, which reads like every shipment in the file is missing. A second
 * profile is refused too: nothing here reads another account, so it could
 * only be a mistake about which one the writes go to.
 *
 * @param config - Validated configuration
 * @returns The core profile, as GOScript registered its clients
 * @throws Error when the run was not given exactly one profile, or it is not a core one
 */
export function resolveCoreProfile(config: SendExtendTtlConfig): string {
  // `aws.profiles` may carry `profile:fallback` entries; GOScript registers the
  // clients under the plain names.
  const profiles = parseAwsProfileEntries(config.awsProfiles).profileNames;
  const [profile] = profiles;

  if (profiles.length !== 1 || profile === undefined) {
    throw new Error(
      `Pass exactly one profile, the '${config.accountsCore}' one: ${config.tableName} lives on that account only. ` +
        `Given: [${profiles.join(', ')}].`,
    );
  }
  if (!profile.includes(config.accountsCore)) {
    throw new Error(
      `Profile '${profile}' does not look like a '${config.accountsCore}' profile, ` +
        `and ${config.tableName} lives on that account.`,
    );
  }

  return profile;
}
