import type { WatchtowerClient } from '@go-automation/go-watchtower-client';

import { runAlarmNames } from '../alarms/runAlarmNames.js';
import { RunStore } from '../run/RunStore.js';
import type { Dossier } from '../types/Dossier.js';
import { resolveWatchtowerTargets, watchtowerFromEnv } from '../watchtower/watchtowerAccess.js';
import type { WatchtowerTargets } from '../types/WatchtowerTargets.js';
import { snapshotSummary, watchtowerSnapshot } from '../watchtower/watchtowerSnapshot.js';

/**
 * `watchtower`: the occurrences and analyses of the runbook's alarms: every alias of the runbook in the code or,
 * when there is none, the alarm the source names and its siblings of the other environments. The siblings a registered
 * runbook does not answer to are only listed. The census of the product is read only with `census`.
 *
 * @param dir - The run folder
 * @param options - Recent events per alarm and whether to read the census
 * @param env - The environment, for the Watchtower configuration
 * @returns The result printed on stdout
 */
export async function watchtowerCommand(
  dir: string,
  options: { readonly events: number; readonly census: boolean },
  env: NodeJS.ProcessEnv,
): Promise<Record<string, unknown>> {
  const dossier = await RunStore.readJson<Dossier>(dir, 'dossier.json');
  const alarmNames = await runAlarmNames(dir);
  const { client } = watchtowerFromEnv(env);
  await client.login();
  const resolution =
    alarmNames.length > 0
      ? await resolveWatchtowerTargets(client, alarmNames)
      : await sourceTargets(client, dossier.alarm.name);
  const snapshots = await Promise.all(
    resolution.targets.map(async (target) => watchtowerSnapshot(client, target, options.events)),
  );
  await RunStore.writeJson(dir, 'watchtower.json', { resolution, snapshots });
  const productIds = [...new Set(resolution.targets.map((target) => target.productId))];
  let census: Record<string, unknown> | undefined;
  if (options.census) {
    const censuses = await Promise.all(productIds.map(async (id) => client.getProductCensus(id)));
    await RunStore.writeJson(dir, 'watchtower-census.json', censuses);
    census = {
      file: 'watchtower-census.json',
      counts: censuses.map((entry) => ({
        resources: entry.resources.length,
        downstreams: entry.downstreams.length,
        finalActions: entry.finalActions.length,
        runbooks: entry.runbooks.length,
      })),
    };
  }
  return {
    ok: resolution.missing.length === 0 && resolution.ambiguous.length === 0,
    ...(resolution.missing.length === 0 ? {} : { missing: resolution.missing }),
    ...(resolution.ambiguous.length === 0 ? {} : { ambiguous: resolution.ambiguous }),
    ...(resolution.siblings.length === 0 ? {} : { notInRunbook: resolution.siblings }),
    alarms: snapshots.map(snapshotSummary),
    ...(census === undefined ? {} : { census }),
    file: 'watchtower.json',
  };
}

/** The alarm a source names with its siblings: a generic name may exist only as one alarm per environment. */
async function sourceTargets(
  client: Pick<WatchtowerClient, 'listProducts' | 'listProductAlarms'>,
  name: string,
): Promise<WatchtowerTargets> {
  const named = await resolveWatchtowerTargets(client, [name]);
  if (named.siblings.length === 0) return named;
  const names = named.missing.length === 0 ? [name, ...named.siblings] : named.siblings;
  return resolveWatchtowerTargets(client, names);
}
