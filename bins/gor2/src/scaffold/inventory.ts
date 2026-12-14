import * as path from 'node:path';
import { pathToFileURL } from 'node:url';

import { listFiles } from '@pagopa/go-common/files';

import { INVENTORY_DIR } from '../constants.js';
import type { Donor } from '../types/Donor.js';
import { STANDARD_FILES } from './familyRules.js';

const PRODUCTS = ['send', 'interop'];

/**
 * The runbook folders of the inventory, with their files and whether they are plain enough to copy.
 * Complexity: O(F) over the inventory files.
 *
 * @returns One entry per runbook folder
 */
export async function listRunbookFolders(): Promise<ReadonlyArray<Donor>> {
  const byDir = new Map<string, string[]>();
  for (const product of PRODUCTS) {
    const root = path.join(INVENTORY_DIR, product);
    for (const file of await listFiles(root, { recursive: true, optional: true })) {
      const parts = file.split(path.sep);
      if (parts.length !== 3 || parts[0] === 'shared' || parts[0] === '__tests__') continue;
      const dir = path.join(product, parts[0] ?? '', parts[1] ?? '');
      byDir.set(dir, [...(byDir.get(dir) ?? []), parts[2] ?? '']);
    }
  }
  return [...byDir].map(([dir, files]) => {
    const [product = '', family = '', key = ''] = dir.split(path.sep);
    return {
      key,
      product: product.toUpperCase(),
      family,
      dir: path.join(INVENTORY_DIR, dir),
      files: files.toSorted(),
      plain: files.every((file) => STANDARD_FILES.has(file)),
    };
  });
}

/**
 * The keys and alarm names of the catalog, read from the sources.
 *
 * @returns Every key and alarm name, with the runbook that owns it
 */
export async function catalogNames(): Promise<ReadonlyMap<string, string>> {
  const module = (await import(pathToFileURL(path.join(INVENTORY_DIR, 'manifest.ts')).href)) as {
    readonly INVENTORY_MANIFEST: ReadonlyArray<{ readonly key: string; readonly alarmNames: ReadonlyArray<string> }>;
  };
  const names = new Map<string, string>();
  for (const registration of module.INVENTORY_MANIFEST) {
    names.set(registration.key, registration.key);
    for (const alias of registration.alarmNames) names.set(alias, registration.key);
  }
  return names;
}

/**
 * Resolves an alarm name in the catalog of the sources, building its runbook as the runtime does.
 *
 * @param alias - The alarm name
 * @returns The key of its runbook, or `undefined` when no runbook claims it
 * @throws Error when the runbook does not build
 */
export async function resolveAlias(alias: string): Promise<string | undefined> {
  const module = (await import(pathToFileURL(path.join(INVENTORY_DIR, 'index.ts')).href)) as {
    readonly RUNBOOK_CATALOG: {
      resolveByAlarmName(name: string): { readonly descriptor: { readonly key: string } } | undefined;
    };
  };
  return module.RUNBOOK_CATALOG.resolveByAlarmName(alias)?.descriptor.key;
}
