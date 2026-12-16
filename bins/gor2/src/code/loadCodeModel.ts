import * as path from 'node:path';
import { pathToFileURL } from 'node:url';

import { listFiles } from '@pagopa/go-common/files';
import { GOBinaryFileImporter } from '@pagopa/go-common/importers';

import { genericAlarmName } from '../alarms/alarmNames.js';
import { INVENTORY_DIR, REPO_ROOT } from '../constants.js';
import { resourceNamesIn } from '../dossier/resourceNames.js';
import type { Catalog } from '../types/Catalog.js';
import type { CatalogDescriptor } from '../types/CatalogDescriptor.js';
import type { CodeModel } from '../types/CodeModel.js';

/**
 * Finds the automated runbook of an alarm in the catalog (see {@link findDescriptor}), loaded from the sources of `packages/go-runbook` so that
 * changes not yet compiled are seen too, and describes it: known errors, the files of its own folder only, and the
 * resource names its sources mention.
 *
 * @param alarmName - The alarm name the source documents
 * @param fallbackKey - A key to try when no runbook answers to the alarm name
 * @returns The code model; `absent` when the catalog has no such runbook
 */
export async function loadCodeModel(alarmName: string, fallbackKey?: string): Promise<CodeModel> {
  const catalog = await loadCatalog();
  const descriptor = findDescriptor(catalog, alarmName, fallbackKey);
  if (descriptor === undefined) {
    return { status: 'absent', alarmNames: [], files: [], knownErrors: [], resources: { logGroups: [], lambdas: [] } };
  }
  const files = await runbookFiles(descriptor.key);
  const sources = await Promise.all(files.filter((file) => file.endsWith('.ts')).map(readText));
  const directory = runbookDirectory(files, descriptor.key);
  return {
    status: 'registered',
    key: descriptor.key,
    product: descriptor.product,
    kind: descriptor.kind,
    alarmNames: descriptor.alarmNames,
    ...(directory === undefined ? {} : { directory }),
    files: files.map((file) => path.relative(REPO_ROOT, file)),
    knownErrors: descriptor.knownErrors.map((error) => ({
      code: error.code,
      title: error.title,
      ...(error.resolution === undefined ? {} : { resolution: error.resolution }),
    })),
    resources: resourceNamesIn(sources),
  };
}

/**
 * Finds the runbook of the alarm a source documents. The source may name the alarm of one environment, or the generic
 * name the runbook declines per environment, so after the exact alarm name and the exact key it compares the names
 * without their environment, and accepts only a runbook that is the single one to match.
 *
 * @param catalog - The runbook catalog
 * @param alarmName - The alarm name the source documents
 * @param fallbackKey - A key to try when no runbook answers to the alarm name
 * @returns The descriptor, or `undefined` when there is none or the choice is not unique
 */
export function findDescriptor(
  catalog: Catalog,
  alarmName: string,
  fallbackKey?: string,
): CatalogDescriptor | undefined {
  const exact =
    catalog.resolveByAlarmName(alarmName) ??
    catalog.resolveByKey(alarmName) ??
    (fallbackKey === undefined ? undefined : catalog.resolveByKey(fallbackKey));
  if (exact !== undefined) return exact.descriptor;
  const generic = genericAlarmName(alarmName);
  const matches = catalog
    .listDescriptors()
    .filter(({ key, alarmNames }) => [key, ...alarmNames].some((name) => genericAlarmName(name) === generic));
  return matches.length === 1 ? matches[0] : undefined;
}

async function loadCatalog(): Promise<Catalog> {
  const module = (await import(pathToFileURL(path.join(INVENTORY_DIR, 'index.ts')).href)) as {
    readonly RUNBOOK_CATALOG: Catalog;
  };
  return module.RUNBOOK_CATALOG;
}

async function runbookFiles(key: string): Promise<ReadonlyArray<string>> {
  const all = await listFiles(INVENTORY_DIR, { recursive: true });
  const marker = `${path.sep}${key}${path.sep}`;
  return all
    .map((file) => path.join(INVENTORY_DIR, file))
    .filter((file) => file.includes(marker) && !file.includes(`${path.sep}__tests__${path.sep}`));
}

function runbookDirectory(files: ReadonlyArray<string>, key: string): string | undefined {
  const marker = `${path.sep}${key}${path.sep}`;
  const first = files[0];
  return first === undefined
    ? undefined
    : path.relative(REPO_ROOT, first.slice(0, first.indexOf(marker) + marker.length - 1));
}

async function readText(file: string): Promise<string> {
  return (await new GOBinaryFileImporter({ inputPath: file }).import())?.toString('utf8') ?? '';
}
