import type { AlarmEnvironment } from '../types/AlarmEnvironment.js';

const SEPARATOR = /[-_.]/;
const ENVIRONMENTS: ReadonlySet<string> = new Set<AlarmEnvironment>(['prod', 'uat', 'att', 'test', 'dev']);
/** The names Watchtower gives to the environments. */
const WATCHTOWER_NAMES: Readonly<Record<AlarmEnvironment, ReadonlyArray<string>>> = {
  prod: ['prod', 'produzione'],
  uat: ['uat'],
  att: ['att', 'attestazione'],
  test: ['test', 'collaudo'],
  dev: ['dev'],
};
/** Watchtower files every alarm of the public catalog under an environment of its own. */
const PUBLIC_CATALOG = /(?:^|[-_.])public-catalog(?:$|[-_.])/i;
const PUBLIC_CATALOG_ENVIRONMENT = 'catalog';

/**
 * The environment an alarm name belongs to, wherever the name writes it and however many times: at the end
 * (`…-errors-prod`), in the middle (`interop-api-1.0-prod-apigw-5xx`) or repeated
 * (`interop-att-eservices-att-apigw-4xx`).
 *
 * @param name - An alarm name
 * @returns The environment; `undefined` for a generic name, or for one that writes two different environments
 */
export function alarmEnvironment(name: string): AlarmEnvironment | undefined {
  const found = new Set(tokensOf(name).filter(isEnvironment));
  const [environment] = found;
  return found.size === 1 ? environment : undefined;
}

/**
 * The form an alarm name shares with its siblings of the other environments: lower case, without any environment.
 *
 * @param name - An alarm name, or the name of the runbook that covers its environments
 * @returns The generic form, to compare names with
 */
export function genericAlarmName(name: string): string {
  return tokensOf(name)
    .filter((token) => !isEnvironment(token))
    .join('-');
}

/**
 * The Watchtower environments an alarm fires in: the one its name writes, or every one for a generic name.
 *
 * @param name - An alarm name
 * @param environments - The names of the environments of its product
 * @returns The names of the environments the alarm fires in
 */
export function watchtowerEnvironmentsOf(name: string, environments: ReadonlyArray<string>): ReadonlyArray<string> {
  if (PUBLIC_CATALOG.test(name)) {
    const catalog = environments.filter((candidate) => candidate.toLowerCase() === PUBLIC_CATALOG_ENVIRONMENT);
    if (catalog.length > 0) return catalog;
  }
  const environment = alarmEnvironment(name);
  if (environment === undefined) return environments;
  const named = environments.filter((candidate) => isWatchtowerEnvironment(candidate, environment));
  return named.length > 0 ? named : environments;
}

/**
 * Tells whether a Watchtower environment is the one asked for, by its own name or as alarm names write it
 * (`Collaudo` or `test`).
 *
 * @param candidate - The name of a Watchtower environment
 * @param wanted - The environment asked for, case ignored
 * @returns Whether they are the same environment
 */
export function isWatchtowerEnvironment(candidate: string, wanted: string): boolean {
  const [name, asked] = [candidate.toLowerCase(), wanted.toLowerCase()];
  return name === asked || (isEnvironment(asked) && WATCHTOWER_NAMES[asked].includes(name));
}

function tokensOf(name: string): ReadonlyArray<string> {
  return name.toLowerCase().split(SEPARATOR);
}

function isEnvironment(token: string): token is AlarmEnvironment {
  return ENVIRONMENTS.has(token);
}
