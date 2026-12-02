import type { AWSCloudWatchLogsTimeRange } from '@pagopa/go-aws/cloudwatch-logs/insights';
import type { AlarmQuery } from '../types/AlarmQuery.js';
import type { PatternQuery } from '../types/PatternQuery.js';
import type { AlarmPatternConfigFile } from '../types/PatternTypes.js';
import type { QueryTemplate } from '../types/QueryTemplate.js';
import { composeWindowFilter } from './occurrence-windows.js';

const VARIABLE = /\{\{([A-Za-z_][A-Za-z0-9_]*)\}\}/g;
const VARIABLE_VALUE = /^[A-Za-z0-9._/-]+$/;
const PATTERN_FIELD = /^@?(?:[A-Za-z_](?:\w|\.(?=\w))*|`[^`\r\n\0]+`)$/;
const API_GATEWAY_TEMPLATE = 'interop-apigw';
const INTEROP_K8S_LOG_GROUP = '/aws/eks/interop-eks-cluster-{{env}}/application';

/**
 * Describes the query of an alarm for the log and the HTML report.
 * @param alarmQuery - Resolved query of the alarm
 * @returns The template and its variables, or the manual query label
 */
export function describeAlarmQuery(alarmQuery: AlarmQuery): string {
  const variables = Object.entries(alarmQuery.variables)
    .filter(([name]) => name !== 'alarmName')
    .map(([name, value]) => `${name}=${value}`)
    .join(', ');
  const label = alarmQuery.templateId === undefined ? 'Query manuale' : `Modello di query: ${alarmQuery.templateId}`;
  return variables === '' ? label : `${label} (${variables})`;
}

/** Projected field name shared by the read query and its decoder. */
export const LOG_TEXT_FIELD = 'goPatternText';

/** Maximum number of events downloaded per read (one window of an occurrence) by the local engine. */
export const MAX_LOG_ROWS_PER_READ = 10_000;

/** Ordered by precedence for automatic selection. */
export const QUERY_TEMPLATES: ReadonlyArray<QueryTemplate> = [
  {
    id: 'interop-k8s-frontend',
    description: 'Allarmi k8s di Interop sui pod frontend',
    alarmNamePattern: /^k8s-(?<podApp>interop-[a-z0-9-]+-frontend)-errors-(?<env>[a-z]+)(?:$|-[a-z0-9-]+$)/,
    logGroup: INTEROP_K8S_LOG_GROUP,
    query: {
      lines: [
        'filter @logStream not like /adot-collector/',
        'filter @message like /ERROR/',
        'filter ispresent(log)',
        'filter pod_app = "{{podApp}}"',
      ],
      patternField: 'log',
    },
  },
  {
    id: 'interop-k8s-backend',
    description: 'Allarmi k8s di Interop sui pod backend',
    alarmNamePattern: /^k8s-(?<podApp>interop-be-[a-z0-9-]+?)-errors-(?<env>[a-z]+)$/,
    logGroup: INTEROP_K8S_LOG_GROUP,
    query: {
      lines: [
        'filter @logStream not like /adot-collector/',
        'filter @message like /ERROR/ or stream = "stderr" or @message like /(?i)response 5\\d{2}/',
        'filter ispresent(log)',
        "filter log not like '    at '",
        'filter pod_app = "{{podApp}}"',
        'parse log /^(?<timestamp>\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}\\.\\d{3}Z) ' +
          '(?<level>DEBUG|INFO|WARN|ERROR)(?: \\[[^\\]\\r\\n]+\\])? - (?<tmpMsg>[\\s\\S]*)$/',
        'parse tmpMsg /^(?<blocks>(?:\\[(?:UID|OID|CLIENTID|CID|JTI|SPANID|ET|EV|SV|SID)=[^\\]\\r\\n]+\\] )*)' +
          '[ \\t]*(?<goBackendBody>[\\s\\S]*)$/',
        'parse goBackendBody /^(?<msg>\\S[\\s\\S]*)$/',
        'parse blocks "CID=*]" as cid',
        'fields coalesce(msg, log) as patternText',
      ],
      patternField: 'patternText',
    },
  },
  {
    id: API_GATEWAY_TEMPLATE,
    description: 'Allarmi API Gateway di Interop',
    alarmNamePattern: /^interop-(?<apiName>[a-z0-9.-]+?)-(?<env>[a-z]+)-apigw-(?<statusSuffix>5xx|\d{3})$/,
    logGroup: 'amazon-apigateway-interop-access-logs-{{env}}',
    query: {
      lines: [
        'filter apigwId = "{{apigwId}}"',
        'filter status >= {{statusCode}}',
        'fields concat(sourceIp, " ", status, " ", requestPath) as msg',
      ],
      patternField: 'msg',
    },
  },
];

/**
 * Selects the manual, explicitly selected or automatically matched query and resolves its variables.
 * @param config - Alarm configuration from the JSON file
 * @returns Log group and normalized query
 * @throws If the selected query is missing, malformed or has invalid variables
 */
export function resolveAlarmQuery(config: AlarmPatternConfigFile): AlarmQuery {
  if (config.query !== undefined) {
    return renderAlarmQuery(config, config.query, config.logGroup);
  }

  const template = selectTemplate(config);
  return renderAlarmQuery(config, template.query, config.logGroup ?? template.logGroup, template);
}

/**
 * Restricts the base query to the windows of an occurrence and appends the native clustering command.
 * @param source - Resolved query
 * @param windows - Windows of the occurrence
 * @returns Logs Insights query for the CloudWatch engine
 */
export function composePatternQuery(source: PatternQuery, windows: ReadonlyArray<AWSCloudWatchLogsTimeRange>): string {
  return [...source.lines, composeWindowFilter(windows), `pattern ${source.patternField}`].join('\n| ');
}

/**
 * Projects the text and timestamp of at most one page of log events.
 * @param source - Resolved query
 * @returns Logs Insights query for the Drain engine
 */
export function composeLogReadQuery(source: PatternQuery): string {
  return [
    ...source.lines,
    `fields ${source.patternField} as ${LOG_TEXT_FIELD}`,
    `filter ispresent(${LOG_TEXT_FIELD})`,
    `display @timestamp, ${LOG_TEXT_FIELD}`,
    `limit ${MAX_LOG_ROWS_PER_READ}`,
  ].join('\n| ');
}

function selectTemplate(config: AlarmPatternConfigFile): QueryTemplate {
  const template = QUERY_TEMPLATES.find((candidate) =>
    config.queryTemplate === undefined
      ? candidate.alarmNamePattern?.test(config.alarmName) === true
      : candidate.id === config.queryTemplate,
  );
  if (template !== undefined) return template;

  const available = QUERY_TEMPLATES.map(({ id }) => id).join(', ');
  const reason =
    config.queryTemplate === undefined
      ? 'Nessun modello riconosciuto'
      : `Modello sconosciuto "${config.queryTemplate}"`;
  throw new Error(
    `${reason} per l'allarme "${config.alarmName}". Modelli disponibili: ${available}. Impostare queryTemplate o query.`,
  );
}

function renderAlarmQuery(
  config: AlarmPatternConfigFile,
  source: PatternQuery,
  logGroup: string | undefined,
  template?: QueryTemplate,
): AlarmQuery {
  const context =
    template === undefined
      ? `allarme "${config.alarmName}"`
      : `allarme "${config.alarmName}", modello "${template.id}"`;
  if (logGroup === undefined || logGroup.trim() === '') {
    throw new Error(`logGroup obbligatorio per ${context}.`);
  }

  const variables = resolveVariables(config, context, template);
  const substitute = (value: string): string =>
    value.replace(VARIABLE, (_placeholder: string, name: string) => {
      const replacement = Object.hasOwn(variables, name) ? variables[name] : undefined;
      if (replacement === undefined) {
        throw new Error(`Variabile "${name}" mancante per ${context}. Impostarla in queryVariables.`);
      }
      if (!VARIABLE_VALUE.test(replacement)) {
        throw new Error(`Valore non valido per la variabile "${name}" di ${context}.`);
      }
      return replacement;
    });

  const patternField = source.patternField.trim();
  if (!PATTERN_FIELD.test(patternField)) {
    throw new Error(`patternField non valido per ${context}: "${source.patternField}".`);
  }

  const lines = source.lines
    .map((line, index) => {
      const command = line.trim().replace(/^\|\s*/, '');
      return command.startsWith('#') ? '' : validateCommand(substitute(command), index, context);
    })
    .filter((line) => line.length > 0);

  return {
    logGroup: substitute(logGroup),
    query: { lines, patternField },
    variables,
    ...(template === undefined ? {} : { templateId: template.id }),
  };
}

function resolveVariables(
  config: AlarmPatternConfigFile,
  context: string,
  template: QueryTemplate | undefined,
): Readonly<Record<string, string>> {
  const groups = template?.alarmNamePattern?.exec(config.alarmName)?.groups;
  const overrides = Object.fromEntries(
    Object.entries(config.queryVariables ?? {}).map(([name, value]) => {
      const text = String(value);
      if (!VARIABLE_VALUE.test(text)) {
        throw new Error(`Valore non valido per la variabile "${name}" di ${context}.`);
      }
      return [name, text];
    }),
  );
  const variables: Record<string, string> = { alarmName: config.alarmName, ...groups, ...overrides };

  if (template?.id === API_GATEWAY_TEMPLATE) {
    const suffix = groups?.['statusSuffix'];
    const statusCode = overrides['statusCode'] ?? (suffix === '5xx' ? '500' : suffix);
    if (statusCode !== undefined) {
      if (!/^\d{3}$/.test(statusCode)) {
        throw new Error(`statusCode non valido per ${context}: specificare una soglia numerica di tre cifre.`);
      }
      variables['statusCode'] = statusCode;
    }
  }
  return variables;
}

function validateCommand(command: string, index: number, context: string): string {
  if (/[\r\n]/.test(command)) {
    throw new Error(`Riga ${index + 1} non valida per ${context}: scrivere un comando per riga.`);
  }
  if (/^pattern(?:\s|$)/i.test(command)) {
    throw new Error(`Comando pattern nella riga ${index + 1} di ${context}: usare patternField.`);
  }
  return command;
}
