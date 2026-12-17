import type { FamilyRule } from '../types/FamilyRule.js';
import type { ScaffoldField } from '../types/ScaffoldField.js';
import { varPrefixOf } from './naming.js';

const NAME = /^[a-z][a-z0-9-]*[a-z0-9]$/;
const SEND_LAMBDA = /^[A-Za-z][\w-]*$/;
const VAR_PREFIX = /^[a-z][A-Za-z0-9]*$/;
const LOG_GROUP = /^[\w/.#-]+$/;
const API_ID = /^(?:prod|att|test)=[a-z0-9]+$/;
const API_IDS: Pick<RegExp, 'test'> = { test: (value) => value.split(',').every((entry) => API_ID.test(entry)) };
const ALARM_NAME = /^[\w{}.-]+$/;
const ENVIRONMENTS = /^(?:prod|att|test)(?:,(?:prod|att|test))*$/;
const SEND_SCOPES = ['ENTRY_SERVICE', 'SERVICE'];
const SEND_ACCOUNT_NAMES: ReadonlySet<string> = new Set(['core', 'confinfo']);
/** The environments of SEND, as its alarms and log groups write them. */
export const SEND_ENVIRONMENTS: ReadonlyArray<string> = ['prod', 'uat'];
const LOG_GROUP_PER_ENVIRONMENT: Pick<RegExp, 'test'> = {
  test: (value) => {
    const entries = value.split(',').map((entry) => entry.split('='));
    const names = entries.map(([environment = '']) => environment);
    return (
      entries.every((entry) => entry.length === 2 && LOG_GROUP.test(entry[1] ?? '')) &&
      names.length === SEND_ENVIRONMENTS.length &&
      SEND_ENVIRONMENTS.every((environment) => names.includes(environment))
    );
  },
};
const SEND_LOG_GROUP: Pick<RegExp, 'test'> = {
  test: (value) => LOG_GROUP.test(value) || LOG_GROUP_PER_ENVIRONMENT.test(value),
};

/** The files a donor may have: a runbook with other files carries logic of its own and is not copied. */
export const STANDARD_FILES = new Set([
  'runbook.ts',
  'registration.ts',
  'alarmDefinition.ts',
  'knownErrors.ts',
  'knownServices.ts',
  'knownUrls.ts',
  'queryProfile.ts',
  'downstreamErrorPatterns.ts',
  'podContext.ts',
]);

function sendService(
  scope: ReadonlyArray<string>,
  flag: 'service' | 'lambda',
  logGroupRoot: string,
): ReadonlyArray<ScaffoldField> {
  return [
    {
      flag,
      property: 'name',
      kind: 'property',
      scope,
      required: true,
      pattern: flag === 'lambda' ? SEND_LAMBDA : NAME,
      render: 'string',
    },
    {
      flag: 'var-prefix',
      property: 'varPrefix',
      kind: 'property',
      scope,
      required: true,
      pattern: VAR_PREFIX,
      render: 'string',
      derive: (values) => (values[flag] === undefined ? undefined : varPrefixOf(values[flag])),
    },
    {
      flag: 'log-group',
      property: 'logGroup',
      kind: 'property',
      scope,
      required: true,
      pattern: SEND_LOG_GROUP,
      render: 'sendLogGroup',
      accountFlag: 'account',
      derive: (values) => (values[flag] === undefined ? undefined : `${logGroupRoot}${values[flag]}`),
    },
  ];
}

function varPrefixFrom(flag: string): ScaffoldField {
  return {
    flag: 'var-prefix',
    property: 'varPrefix',
    kind: 'property',
    required: true,
    pattern: VAR_PREFIX,
    render: 'string',
    derive: (values) => (values[flag] === undefined ? undefined : varPrefixOf(values[flag])),
  };
}

const KEY_FIELD: ScaffoldField = {
  flag: 'key',
  property: 'runbookKey',
  kind: 'property',
  required: true,
  pattern: /^.+$/,
  render: 'string',
};

/** The rules of the families `scaffold` knows; a family without rules is refused before copying. */
export const FAMILY_RULES: ReadonlyArray<FamilyRule> = [
  {
    product: 'SEND',
    family: 'apigw',
    fieldFile: 'knownServices.ts',
    fields: [
      ...sendService(SEND_SCOPES, 'service', '/aws/ecs/'),
      {
        flag: 'api-log-group',
        property: 'API_GW_LOG_GROUP',
        kind: 'constant',
        required: true,
        pattern: LOG_GROUP_PER_ENVIRONMENT,
        render: 'sendLogGroupByEnvironment',
        accountFlag: 'api-account',
      },
      {
        flag: 'api-execution-log-group',
        property: 'executionLogGroup',
        kind: 'property',
        scope: ['ENTRY_SERVICE'],
        required: true,
        onlyIfDonorHas: true,
        pattern: LOG_GROUP_PER_ENVIRONMENT,
        render: 'sendLogGroupByEnvironment',
        accountFlag: 'api-account',
      },
    ],
    removeUnlessGiven: [],
    alwaysRemove: [],
    resets: [
      { file: 'knownUrls.ts', constant: 'KNOWN_URLS' },
      { file: 'knownServices.ts', constant: 'REACHABLE_SERVICES' },
    ],
  },
  {
    product: 'SEND',
    family: 'service',
    fieldFile: 'knownServices.ts',
    fields: sendService(SEND_SCOPES, 'service', '/aws/ecs/'),
    removeUnlessGiven: [],
    alwaysRemove: [],
    resets: [],
  },
  {
    product: 'SEND',
    family: 'downstream',
    fieldFile: 'knownServices.ts',
    fields: sendService(SEND_SCOPES, 'service', '/aws/ecs/'),
    removeUnlessGiven: [],
    alwaysRemove: [],
    resets: [],
  },
  {
    product: 'SEND',
    family: 'lambda',
    fieldFile: 'knownServices.ts',
    fields: sendService(['LAMBDA_FUNCTION'], 'lambda', '/aws/lambda/'),
    removeUnlessGiven: [],
    alwaysRemove: [],
    resets: [
      { file: 'knownServices.ts', constant: 'DOWNSTREAMS' },
      { file: 'downstreamErrorPatterns.ts', constant: 'DOWNSTREAM_ERROR_PATTERNS' },
    ],
  },
  {
    product: 'INTEROP',
    family: 'k8s',
    fieldFile: 'alarmDefinition.ts',
    fields: [
      KEY_FIELD,
      { flag: 'pod-app', property: 'podApp', kind: 'property', required: true, pattern: NAME, render: 'string' },
      varPrefixFrom('pod-app'),
      {
        flag: 'alarm-name',
        property: 'alarmName',
        kind: 'property',
        required: false,
        pattern: ALARM_NAME,
        render: 'k8sAlarmName',
      },
      {
        flag: 'environments',
        property: 'environments',
        kind: 'property',
        required: false,
        pattern: ENVIRONMENTS,
        render: 'list',
      },
    ],
    removeUnlessGiven: ['alarmName', 'environments'],
    alwaysRemove: [],
    resets: [],
  },
  {
    product: 'INTEROP',
    family: 'apigw',
    fieldFile: 'alarmDefinition.ts',
    fields: [
      KEY_FIELD,
      { flag: 'service', property: 'serviceName', kind: 'property', required: true, pattern: NAME, render: 'string' },
      varPrefixFrom('service'),
      {
        flag: 'api-gw-profile',
        property: 'apiGwProfileId',
        kind: 'property',
        required: true,
        pattern: NAME,
        render: 'string',
      },
      {
        flag: 'api-gw-ids',
        property: 'apiGwIds',
        kind: 'property',
        required: true,
        pattern: API_IDS,
        render: 'record',
      },
      {
        flag: 'alarm-name',
        property: 'alarmName',
        kind: 'property',
        required: true,
        pattern: ALARM_NAME,
        render: 'apiGwAlarmName',
      },
      { flag: 'pod-app', property: 'podAppFilter', kind: 'property', required: false, pattern: NAME, render: 'string' },
    ],
    removeUnlessGiven: ['podAppFilter'],
    alwaysRemove: ['additionalAlarms'],
    resets: [],
  },
];

/** Every flag of the family fields, account flags included: the command line forwards them to `scaffold`. */
export const SCAFFOLD_FLAGS: ReadonlyArray<string> = [
  ...new Set(
    FAMILY_RULES.flatMap(({ fields }) => fields.flatMap((field) => [field.flag, field.accountFlag ?? []]).flat()),
  ),
];

/**
 * The SEND account a log group field is read in, from the flag the field names.
 *
 * @param field - The field
 * @param values - The values given
 * @returns The account name, or undefined for a field without an account
 * @throws Error when the flag is missing or not a SEND account
 */
export function accountOfField(field: ScaffoldField, values: Readonly<Record<string, string>>): string | undefined {
  if (field.accountFlag === undefined) return undefined;
  const account = values[field.accountFlag];
  if (account === undefined || !SEND_ACCOUNT_NAMES.has(account)) {
    throw new Error(`--${field.flag} needs --${field.accountFlag} core|confinfo: the SEND account of the log group`);
  }
  return account;
}

/**
 * Renders a field value as TypeScript.
 *
 * @param field - The field
 * @param value - The value given or derived
 * @param values - Every value given, for the account of a log group
 * @returns The TypeScript text
 */
export function renderField(
  field: ScaffoldField,
  value: string,
  values: Readonly<Record<string, string>> = {},
): string {
  const quote = (text: string): string => `'${text.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
  switch (field.render) {
    case 'string':
      return quote(value);
    case 'list':
      return `[${value.split(',').map(quote).join(', ')}]`;
    case 'record':
      return `{ ${value
        .split(',')
        .map((pair) => pair.split('='))
        .map(([name = '', id = '']) => `${name}: ${quote(id)}`)
        .join(', ')} }`;
    case 'k8sAlarmName': {
      const body = value.replace(/\{key\}/g, '${runbookKey}').replace(/\{env\}/g, '${environment}');
      return `(${value.includes('{key}') ? 'runbookKey' : '_runbookKey'}, ${value.includes('{env}') ? 'environment' : '_environment'}) => \`${body}\``;
    }
    case 'sendLogGroup':
    case 'sendLogGroupByEnvironment': {
      const account = `SEND_ACCOUNTS.${accountOfField(field, values) ?? ''}`;
      if (!value.includes('=')) return `{ account: ${account}, name: ${quote(value)} }`;
      const names = value
        .split(',')
        .map((pair) => pair.split('='))
        .map(([environment = '', name = '']) => `${environment}: ${quote(name)}`);
      return `{ account: ${account}, name: { ${names.join(', ')} } }`;
    }
    case 'apiGwAlarmName':
      return value.includes('{env}')
        ? `(environment) => \`${value.replace(/\{env\}/g, '${environment}')}\``
        : `() => ${quote(value)}`;
    default:
      throw new Error('unknown field rendering');
  }
}

/**
 * The alarm names a pattern gives in each environment, as the runtime builds them.
 *
 * @param pattern - The pattern, with `{key}` and `{env}`
 * @param key - The runbook key
 * @param environments - The environments
 * @returns The names
 * @throws Error when the pattern has characters an alarm name cannot have
 */
export function alarmNamesOf(pattern: string, key: string, environments: ReadonlyArray<string>): ReadonlyArray<string> {
  if (!ALARM_NAME.test(pattern)) throw new Error(`--alarm-name: invalid value "${pattern}"`);
  return [
    ...new Set(environments.map((environment) => pattern.replace(/\{key\}/g, key).replace(/\{env\}/g, environment))),
  ];
}
