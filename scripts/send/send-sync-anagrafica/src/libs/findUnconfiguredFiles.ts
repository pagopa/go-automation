/**
 * Finds table files the map names nowhere.
 *
 * The mirror of `missing-file`, and the more interesting direction: a file
 * nobody configured is a table somebody expects to be loaded and that no tool
 * will ever load. `pn-helpdesk-roles` was exactly that until the reference
 * added it, and it sat unconfigured in the meantime.
 *
 * Reported, never resolved by decoding the file name into a table name: the
 * map is the only thing that says which account owns a table and what its key
 * schema is, and neither is guessable from a path.
 */

import * as path from 'node:path';

import { listFiles } from '@pagopa/go-common/files';
import { TABLE_FILE_EXTENSION, tableDirectories } from './loadRepositoryItems.js';
import type { AnagraficaTable, RepositoryLayout, UnconfiguredFile } from '../types/index.js';

/**
 * Lists the table files of the given accounts that the map does not declare.
 *
 * @param layout - Repository layout
 * @param accounts - Account directories to look in
 * @param declared - Tables the map declares, each under its owning account
 * @returns One entry per undeclared file
 */
export async function findUnconfiguredFiles(
  layout: RepositoryLayout,
  accounts: ReadonlyArray<string>,
  declared: ReadonlyArray<AnagraficaTable>,
): Promise<ReadonlyArray<UnconfiguredFile>> {
  const declaredByAccount = new Map<string, Set<string>>();
  for (const table of declared) {
    const names = declaredByAccount.get(table.account) ?? new Set<string>();
    names.add(table.name);
    declaredByAccount.set(table.account, names);
  }

  const found: UnconfiguredFile[] = [];

  for (const account of accounts) {
    const names = declaredByAccount.get(account);
    for (const directory of tableDirectories(layout, account)) {
      const files = await listFiles(directory, { extension: TABLE_FILE_EXTENSION, optional: true });

      for (const file of files) {
        const name = file.slice(0, -TABLE_FILE_EXTENSION.length);
        if (names?.has(name) === true) continue;

        found.push({ account, source: path.join(directory, file), name });
      }
    }
  }

  return found;
}
