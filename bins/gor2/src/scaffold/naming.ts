const KEY = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const KEY_END = /[A-Za-z0-9]$/;
const NON_IDENTIFIER = /[^A-Za-z0-9]+/g;
const ACCOUNT_ID = /(?<!\d)\d{12}(?!\d)/g;
const SYNTHETIC_ACCOUNT_IDS = new Set(['000000000000', '123456789012']);
const PROFILE = /\bsso_[\w-]+/;

/**
 * Checks the characters of a runbook key.
 *
 * @param key - The key
 * @returns The problem, or `undefined` when the key is valid
 */
export function keyError(key: string): string | undefined {
  return KEY.test(key) && KEY_END.test(key)
    ? undefined
    : `Invalid key "${key}": letters, digits, ".", "-", "_", starting and ending with a letter or digit`;
}

/**
 * The constant prefix of a runbook: its key in CONSTANT_CASE, without the `pn-` prefix.
 *
 * @param key - The runbook key
 * @returns The prefix, for example `DELIVERY_B2B_API_GW_ALARM`
 */
export function constPrefixOf(key: string): string {
  const constantCase = key
    .replace(/^pn-/, '')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1_$2')
    .replace(/([a-z])([A-Z])/g, '$1_$2')
    .replace(NON_IDENTIFIER, '_')
    .replace(/^_+|_+$/g, '')
    .toUpperCase();
  return /^[0-9]/.test(constantCase) ? `RUNBOOK_${constantCase}` : constantCase;
}

/**
 * The variable prefix of a service: its name in camelCase, without the `pn-` and `interop-be-` prefixes.
 *
 * @param service - The service, Lambda or pod name
 * @returns The prefix, for example `externalChannel`
 */
export function varPrefixOf(service: string): string {
  const [first = '', ...rest] = service
    .replace(/^(?:pn-|interop-be-|interop-)/, '')
    .split(/[-_\s]+/)
    .filter((segment) => segment !== '');
  return `${first.charAt(0).toLowerCase()}${first.slice(1)}${rest.map((s) => s.charAt(0).toUpperCase() + s.slice(1)).join('')}`;
}

/**
 * Looks for AWS account ids and profile names in generated files: runbook code is published.
 *
 * @param files - Name and content of each file
 * @returns The problem, or `undefined` when there is none
 */
export function accountDataError(files: ReadonlyMap<string, string>): string | undefined {
  for (const [name, content] of files) {
    const accountId = [...content.matchAll(ACCOUNT_ID)].some((match) => !SYNTHETIC_ACCOUNT_IDS.has(match[0]));
    if (accountId || PROFILE.test(content)) {
      return `${name}: an AWS account id or profile name; declare logical accounts and keep the ids in aws.account.directory`;
    }
  }
  return undefined;
}
