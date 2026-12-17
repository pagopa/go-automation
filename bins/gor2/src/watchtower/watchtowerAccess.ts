import { WatchtowerClient, type WatchtowerAuthCredentials } from '@go-automation/go-watchtower-client';

import { genericAlarmName, isWatchtowerEnvironment, watchtowerEnvironmentsOf } from '../alarms/alarmNames.js';
import type { RtaPair } from '../types/RtaPair.js';
import type { WatchtowerTarget } from '../types/WatchtowerTarget.js';
import type { WatchtowerTargets } from '../types/WatchtowerTargets.js';

const LOOPBACK_HOSTS: ReadonlySet<string> = new Set(['localhost', '127.0.0.1', '[::1]']);

/**
 * Builds the Watchtower client from the environment only, checked before any request: the URL from
 * `WATCHTOWER_BASE_URL`, or else `WATCHTOWER_API_URL` (HTTPS, or HTTP to this computer only), and the credentials:
 * `WATCHTOWER_EMAIL` and `WATCHTOWER_PASSWORD` when both are set, otherwise a personal API key (`WATCHTOWER_API_KEY` or
 * `GO_WATCHTOWER_API_KEY`). The client refuses redirects on login, refresh and reads.
 *
 * @param env - The environment
 * @returns The client and its base URL
 * @throws Error when the configuration is missing or the URL is not allowed
 */
export function watchtowerFromEnv(env: NodeJS.ProcessEnv): {
  readonly client: WatchtowerClient;
  readonly baseUrl: string;
} {
  const baseUrl = env['WATCHTOWER_BASE_URL'] ?? env['WATCHTOWER_API_URL'] ?? '';
  const credentials = watchtowerCredentials(env);
  if (baseUrl === '' || credentials === undefined) {
    throw new Error('Set WATCHTOWER_BASE_URL and WATCHTOWER_EMAIL and WATCHTOWER_PASSWORD (or WATCHTOWER_API_KEY)');
  }
  const url = new URL(baseUrl);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && LOOPBACK_HOSTS.has(url.hostname))) {
    throw new Error('The Watchtower URL must use HTTPS, or HTTP to this computer');
  }
  const timeout = Number(env['WATCHTOWER_TIMEOUT_MS'] ?? '');
  const client = new WatchtowerClient({
    baseUrl,
    credentials,
    rejectRedirects: true,
    ...(Number.isFinite(timeout) && timeout > 0 ? { timeoutMs: timeout } : {}),
  });
  return { client, baseUrl };
}

/**
 * The Watchtower credentials of the environment: `WATCHTOWER_EMAIL` and `WATCHTOWER_PASSWORD` when both are set,
 * otherwise a personal API key (`WATCHTOWER_API_KEY` or `GO_WATCHTOWER_API_KEY`).
 *
 * @param env - The environment
 * @returns The credentials, or `undefined` when none is set
 */
export function watchtowerCredentials(env: NodeJS.ProcessEnv): WatchtowerAuthCredentials | undefined {
  const email = env['WATCHTOWER_EMAIL'] ?? '';
  const password = env['WATCHTOWER_PASSWORD'] ?? '';
  if (email !== '' && password !== '') return { kind: 'HUMAN', email, password };
  const key = env['WATCHTOWER_API_KEY'] ?? env['GO_WATCHTOWER_API_KEY'] ?? '';
  return key === '' ? undefined : { kind: 'API_KEY', key };
}

/**
 * Finds the Watchtower alarm of every alarm name of a runbook. A name found in more than one product is ambiguous and
 * is not guessed.
 *
 * @param client - Authenticated client
 * @param alarmNames - The alarm names of the runbook (main alarm and aliases)
 * @returns Targets, missing names, ambiguous names and siblings not among the names given
 */
export async function resolveWatchtowerTargets(
  client: Pick<WatchtowerClient, 'listProducts' | 'listProductAlarms'>,
  alarmNames: ReadonlyArray<string>,
): Promise<WatchtowerTargets> {
  const wanted = new Set(alarmNames);
  const generic = new Set(alarmNames.map(genericAlarmName));
  const siblings = new Set<string>();
  const found = new Map<string, WatchtowerTarget[]>();
  for (const product of await client.listProducts()) {
    for (const alarm of await client.listProductAlarms(product.id)) {
      if (!wanted.has(alarm.name)) {
        if (generic.has(genericAlarmName(alarm.name))) siblings.add(alarm.name);
        continue;
      }
      const list = found.get(alarm.name) ?? [];
      list.push({ productId: product.id, productName: product.name, alarmId: alarm.id, alarmName: alarm.name });
      found.set(alarm.name, list);
    }
  }
  const targets: WatchtowerTarget[] = [];
  const missing: string[] = [];
  const ambiguous: string[] = [];
  for (const name of wanted) {
    const matches = found.get(name) ?? [];
    if (matches.length === 0) missing.push(name);
    else if (matches.length > 1) ambiguous.push(name);
    else targets.push(...matches);
  }
  return { targets, missing, ambiguous, siblings: [...siblings].sort() };
}

/**
 * Pairs every alarm with the environments it fires in: an alarm whose name writes an environment (the INTEROP aliases,
 * one per environment) belongs to that environment only; a generic alarm belongs to every environment of its product.
 *
 * @param client - Authenticated client
 * @param targets - The resolved alarms
 * @param environment - Keep only this environment, by its Watchtower name or as alarm names write it, case ignored
 * @returns The pairs, in the order of the targets and of the environments
 */
export async function environmentPairs(
  client: Pick<WatchtowerClient, 'listProductEnvironments'>,
  targets: ReadonlyArray<WatchtowerTarget>,
  environment?: string,
): Promise<ReadonlyArray<RtaPair>> {
  const byProduct = new Map<string, ReadonlyArray<{ readonly id: string; readonly name: string }>>();
  const pairs: RtaPair[] = [];
  for (const target of targets) {
    let environments = byProduct.get(target.productId);
    if (environments === undefined) {
      environments = (await client.listProductEnvironments(target.productId)).toSorted((a, b) => a.order - b.order);
      byProduct.set(target.productId, environments);
    }
    const names = new Set(
      watchtowerEnvironmentsOf(
        target.alarmName,
        environments.map((env) => env.name),
      ),
    );
    for (const env of environments) {
      if (!names.has(env.name)) continue;
      if (environment !== undefined && !isWatchtowerEnvironment(env.name, environment)) continue;
      pairs.push({ target, environmentId: env.id, environmentName: env.name });
    }
  }
  return pairs;
}
