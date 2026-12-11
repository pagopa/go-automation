import { RunStore } from '../run/RunStore.js';
import type { CodeModel } from '../types/CodeModel.js';
import type { Dossier } from '../types/Dossier.js';
import { resolveWatchtowerTargets, watchtowerFromEnv } from '../watchtower/watchtowerAccess.js';
import { snapshotSummary, watchtowerSnapshot } from '../watchtower/watchtowerSnapshot.js';

/**
 * `watchtower`: the occurrences and analyses of the runbook's alarms (every alias of the catalog runbook, or the
 * source alarm when there is none). The census of the product is read only with `census`.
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
  const code = await RunStore.readJson<CodeModel>(dir, 'code.json');
  const alarmNames = code.alarmNames.length > 0 ? code.alarmNames : [dossier.alarm.name];
  const { client } = watchtowerFromEnv(env);
  await client.login();
  const resolution = await resolveWatchtowerTargets(client, alarmNames);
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
    alarms: snapshots.map(snapshotSummary),
    ...(census === undefined ? {} : { census }),
    file: 'watchtower.json',
  };
}
