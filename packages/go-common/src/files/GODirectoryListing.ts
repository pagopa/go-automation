/**
 * GO Directory Listing
 * Reads which files a directory holds
 */

import type { Dirent } from 'node:fs';
import * as fs from 'node:fs/promises';

import { isEnoentError } from '../utils/GOTypeGuards.js';
import type { GOListFilesOptions } from './GOListFilesOptions.js';

/**
 * Lists the regular files of a directory, without descending into subdirectories.
 *
 * @param directory - Directory to read
 * @param options - Extension filter and whether a missing directory is allowed
 * @returns The file names, sorted, without the directory
 * @throws Error when the directory cannot be read, unless it does not exist and `optional` is set
 *
 * @example
 * ```typescript
 * const tables = await listFiles(directory, { extension: '.json', optional: true });
 * ```
 */
export async function listFiles(directory: string, options: GOListFilesOptions = {}): Promise<ReadonlyArray<string>> {
  const { extension, optional = false } = options;

  let entries: ReadonlyArray<Dirent>;
  try {
    entries = await fs.readdir(directory, { withFileTypes: true });
  } catch (error: unknown) {
    if (optional && isEnoentError(error)) return [];
    throw error;
  }

  const names: string[] = [];
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    if (extension !== undefined && !entry.name.endsWith(extension)) continue;
    names.push(entry.name);
  }

  return names.sort();
}
