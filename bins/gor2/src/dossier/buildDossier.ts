import type { ChangelogEntry } from '../types/ChangelogEntry.js';
import type { ConfluencePage } from '../types/ConfluencePage.js';
import type { Dossier } from '../types/Dossier.js';
import type { KnownCase } from '../types/KnownCase.js';
import type { StorageInventory } from '../types/StorageInventory.js';
import type { StorageTable } from '../types/StorageTable.js';
import { canonicalLogGroup, resourceNamesIn } from './resourceNames.js';

const CHANGELOG_ROWS = 3;
const KNOWN_CASES_SECTION = /errori noti|casi noti|known errors/i;
const CHANGELOG_SECTION = /revision|changelog/i;

type Json = Readonly<Record<string, unknown>>;

/**
 * Builds the dossier of a go-runbooks YAML from its rendered JSON: only the `data` of the blocks that matter, never the
 * whole `variables` tree.
 *
 * @param rendered - The JSON written by `npm run render -- <file> -f json`
 * @param ref - Path of the YAML below `data/runbooks/`
 * @returns The dossier
 */
export function yamlDossier(rendered: unknown, ref: string): Dossier {
  const document = asRecord(rendered);
  const metadata = asRecord(document['metadata']);
  const sections = asArray(document['sections']).map(asRecord);
  const dataOf = (block: string): Json => asRecord(sections.find((section) => section['block'] === block)?.['data']);

  const logGroups = new Set<string>();
  const lambdas = new Set<string>();
  const apis = new Set<string>();
  for (const section of sections) collectResources(section['data'], logGroups, lambdas, apis);

  const alarmInfo = dataOf('common/alarm-info');
  const impacted = dataOf('common/impacted-systems');
  const title = asString(metadata['title']) ?? asString(metadata['id']) ?? ref;
  return {
    source: { kind: 'yaml', ref, title },
    alarm: {
      name: asString(alarmInfo['alarm_name']) ?? asString(dataOf('common/go-analyze-alarm')['alarm_name']) ?? title,
      environments: asArray(alarmInfo['environments']).flatMap((value) => asString(value) ?? []),
    },
    resources: {
      logGroups: [...logGroups].sort(),
      lambdas: [...lambdas].sort(),
      apis: [...apis].sort(),
      services: namesOf(impacted['services']),
      downstreams: namesOf(impacted['downstreams']),
    },
    knownCases: asArray(dataOf('common/known-errors')['known_errors']).map((value) => yamlCase(asRecord(value))),
    changelog: asArray(dataOf('common/changelog')['changelog'])
      .map((value) => {
        const entry = asRecord(value);
        return {
          date: asString(entry['date']) ?? '',
          author: asString(entry['author']) ?? '',
          description: asString(entry['description']) ?? '',
        };
      })
      .slice(-CHANGELOG_ROWS),
  };
}

/**
 * Builds the dossier of a Confluence page from its inventory: known cases from the table of the known-errors section,
 * resources from the names written anywhere in the page, the changelog from the revisions table.
 *
 * @param page - The page, for title and version
 * @param inventory - Its text inventory
 * @returns The dossier
 */
export function confluenceDossier(page: ConfluencePage, inventory: StorageInventory): Dossier {
  const texts = [
    ...inventory.nodes.map((node) => node.text),
    ...inventory.tables.flatMap((table) => table.rows.flat()),
  ];
  const { logGroups, lambdas } = resourceNamesIn(texts);
  const casesTable = inventory.tables.find((table) => KNOWN_CASES_SECTION.test(table.section ?? ''));
  const changelogTable = inventory.tables.find((table) => CHANGELOG_SECTION.test(table.section ?? ''));
  return {
    source: { kind: 'confluence', ref: page.id, version: page.version.number, title: page.title },
    alarm: { name: page.title.trim(), environments: [] },
    resources: { logGroups, lambdas, apis: [], services: [], downstreams: [] },
    knownCases: casesTable === undefined ? [] : tableCases(casesTable),
    changelog: changelogTable === undefined ? [] : tableChangelog(changelogTable),
  };
}

function yamlCase(entry: Json): KnownCase {
  const code = asString(entry['code']);
  const errorMessage = asString(entry['error_message']);
  const resolution = asString(entry['resolution']);
  const automated = entry['automated'];
  return {
    ...(code === undefined ? {} : { code }),
    title: asString(entry['title']) ?? asString(entry['description']) ?? '',
    ...(errorMessage === undefined ? {} : { errorMessage }),
    ...(resolution === undefined ? {} : { resolution }),
    ...(typeof automated === 'boolean' ? { automated } : {}),
  };
}

function tableCases(table: StorageTable): KnownCase[] {
  const column = (pattern: RegExp): number => table.headers.findIndex((header) => pattern.test(header));
  const codeAt = column(/codice|code/i);
  const titleAt = column(/titolo|caso|errore|descrizione|title/i);
  const messageAt = column(/messaggio|message|log/i);
  const resolutionAt = column(/risoluzione|azion|resolution/i);
  const cell = (row: ReadonlyArray<string>, index: number): string | undefined =>
    index < 0 || row[index] === undefined || row[index] === '' ? undefined : row[index];
  return table.rows.map((row) => {
    const code = cell(row, codeAt);
    const errorMessage = cell(row, messageAt);
    const resolution = cell(row, resolutionAt);
    return {
      ...(code === undefined ? {} : { code }),
      title: cell(row, titleAt) ?? row.find((value) => value !== '') ?? '',
      ...(errorMessage === undefined ? {} : { errorMessage }),
      ...(resolution === undefined ? {} : { resolution }),
    };
  });
}

function tableChangelog(table: StorageTable): ChangelogEntry[] {
  return table.rows
    .filter((row) => row.length >= 3)
    .map((row) => ({ date: row[0] ?? '', author: row[1] ?? '', description: row.slice(2).join(' ') }))
    .slice(-CHANGELOG_ROWS);
}

function collectResources(value: unknown, logGroups: Set<string>, lambdas: Set<string>, apis: Set<string>): void {
  if (Array.isArray(value)) {
    for (const item of value) collectResources(item, logGroups, lambdas, apis);
    return;
  }
  if (typeof value !== 'object' || value === null) return;
  for (const [key, child] of Object.entries(value)) {
    if (typeof child === 'string') {
      if (/log_group$/.test(key)) logGroups.add(canonicalLogGroup(child));
      else if (/(^|_)lambda(_name)?$/.test(key)) lambdas.add(child);
      else if (key === 'api_name') apis.add(child);
    } else if (key !== 'steps') {
      collectResources(child, logGroups, lambdas, apis);
    }
  }
}

function namesOf(value: unknown): string[] {
  return asArray(value).flatMap((item) => asString(asRecord(item)['name']) ?? []);
}

function asRecord(value: unknown): Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Json) : {};
}

function asArray(value: unknown): ReadonlyArray<unknown> {
  return Array.isArray(value) ? value : [];
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' && value !== '' ? value : undefined;
}
