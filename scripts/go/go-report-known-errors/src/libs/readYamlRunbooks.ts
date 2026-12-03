import * as fs from 'node:fs/promises';
import * as path from 'node:path';

import { GOYAMLParser, isYAMLObject, type YAMLValue } from '@pagopa/go-common/parsers';

import type { YamlKnownError, YamlRunbook } from '../types/index.js';

/** The blocks of go-runbooks that list known errors, in `vars.known_errors`. */
const KNOWN_ERROR_BLOCKS: ReadonlySet<string> = new Set(['common/known-errors', 'common/alarm-analysis']);

/** The selectors of shared collections, which the render of go-runbooks expands and this report does not. */
const SHARED_REFERENCES: ReadonlyArray<string> = ['known_errors_refs', 'known_errors_groups'];

/** A variable written as `{{ name }}` in a text, which the render of go-runbooks replaces with its value. */
const VARIABLE = /\{\{\s*([A-Za-z_]\w*)\s*\}\}/gu;

/** The folder of go-runbooks that holds the runbooks of the alarms. */
const ALARMS_FOLDER = 'alarms';

/** A YAML file, with either suffix go-runbooks reads. */
const YAML_FILE = /\.ya?ml$/u;

/** The file of the variables of a folder of go-runbooks, which is not a runbook. */
const DEFAULTS_FILE = /^defaults\.ya?ml$/u;

function stringsOf(value: YAMLValue): string[] {
  if (typeof value === 'string') return [value];
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}

/** The text with its `{{ name }}` variables replaced by their text values; any other expression stays as it is. */
function textOf(value: YAMLValue, scope: Readonly<Record<string, YAMLValue>>): string | undefined {
  if (typeof value !== 'string') return undefined;
  return value.replace(VARIABLE, (expression, name: string) => {
    const replacement = scope[name];
    return typeof replacement === 'string' ? replacement : expression;
  });
}

/** The alarm names of the variables, with their `{{ name }}` variables replaced from the scope. */
function alarmNamesOf(vars: Readonly<Record<string, YAMLValue>>, scope: Readonly<Record<string, YAMLValue>>): string[] {
  return [...stringsOf(vars['alarm_name']), ...stringsOf(vars['alarm_names'])].map(
    (name) => textOf(name, scope) ?? name,
  );
}

function knownErrorsOf(list: YAMLValue, scope: Readonly<Record<string, YAMLValue>>): YamlKnownError[] {
  if (!Array.isArray(list)) return [];
  return list.filter(isYAMLObject).flatMap((item) => {
    const code = item['code'];
    if (typeof code !== 'string') return [];
    return [
      {
        code,
        title: textOf(item['title'], scope),
        description: textOf(item['description'], scope),
        resolution: textOf(item['resolution'], scope),
      },
    ];
  });
}

/**
 * Reads what the report needs of a YAML runbook of go-runbooks: its id, the alarm names of its blocks and variables, and
 * the known errors of its `common/known-errors` and `common/alarm-analysis` blocks, written in the block or, when the
 * block has none, in the variables of the runbook.
 *
 * @param document - The parsed YAML file
 * @param folderProduct - The product of the folder of the file, upper case
 * @param inAlarmsFolder - Whether the file is in an `alarms` folder
 * @returns The runbook, or undefined when the document is not a runbook (no `metadata.id` or no `blocks`)
 */
export function parseYamlRunbook(
  document: YAMLValue,
  folderProduct?: string,
  inAlarmsFolder = false,
): YamlRunbook | undefined {
  if (!isYAMLObject(document)) return undefined;
  const { metadata, variables, blocks } = document;
  if (!isYAMLObject(metadata) || typeof metadata['id'] !== 'string' || !Array.isArray(blocks)) return undefined;
  const runbookVars = isYAMLObject(variables) ? variables : {};
  const alarmNames = new Set(alarmNamesOf(runbookVars, runbookVars));
  const knownErrors: YamlKnownError[] = [];
  let hasSharedReferences = false;
  for (const entry of blocks.filter(isYAMLObject)) {
    const vars = isYAMLObject(entry['vars']) ? entry['vars'] : {};
    const scope = { ...runbookVars, ...vars };
    for (const name of alarmNamesOf(vars, scope)) alarmNames.add(name);
    if (typeof entry['block'] !== 'string' || !KNOWN_ERROR_BLOCKS.has(entry['block'])) continue;
    knownErrors.push(...knownErrorsOf(vars['known_errors'] ?? runbookVars['known_errors'], scope));
    hasSharedReferences ||= SHARED_REFERENCES.some((key) => vars[key] !== undefined || runbookVars[key] !== undefined);
  }
  return {
    id: metadata['id'],
    folderProduct,
    isAlarm: inAlarmsFolder || alarmNames.size > 0,
    alarmNames: [...alarmNames],
    knownErrors,
    hasSharedReferences,
  };
}

/**
 * Reads every YAML runbook of a folder of go-runbooks, recursively, in the order of their paths; the first folder under
 * it names the product of a runbook, as `send/` in `data/runbooks`.
 *
 * @param runbooksDir - The folder, as `go-runbooks/data/runbooks`
 * @returns The runbooks; files that are not runbooks are left out
 */
export async function readYamlRunbooks(runbooksDir: string): Promise<ReadonlyArray<YamlRunbook>> {
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- the folder is the one the operator passed.
  const entries = await fs.readdir(runbooksDir, { recursive: true, withFileTypes: true });
  const files = entries
    .filter((entry) => entry.isFile() && YAML_FILE.test(entry.name) && !DEFAULTS_FILE.test(entry.name))
    .map((entry) => path.join(entry.parentPath, entry.name))
    .sort();
  const runbooks = await Promise.all(
    files.map(async (file) => {
      const folders = path.dirname(path.relative(runbooksDir, file)).split(path.sep);
      const folderProduct = folders[0] === '.' ? undefined : folders[0]?.toUpperCase();
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- the files are listed from that folder.
      const document = GOYAMLParser.parseContent(await fs.readFile(file, 'utf8'));
      return parseYamlRunbook(document, folderProduct, folders.includes(ALARMS_FOLDER));
    }),
  );
  return runbooks.filter((runbook) => runbook !== undefined);
}
