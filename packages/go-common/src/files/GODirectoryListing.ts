/**
 * GO Directory Listing
 * Reads which files a directory holds
 */

import type { Dirent } from 'node:fs';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';

import { isEnoentError } from '../utils/GOTypeGuards.js';
import type { GOListFilesOptions } from './GOListFilesOptions.js';

/**
 * Lists the regular files of a directory; with `recursive`, also those of its subdirectories, at any depth.
 *
 * @param directory - Directory to read
 * @param options - Extension filter, whether a missing directory is allowed and whether to read the subdirectories
 * @returns The file paths relative to the directory, sorted: the bare names without `recursive`
 * @throws Error when the directory cannot be read, unless it does not exist and `optional` is set
 *
 * @example
 * ```typescript
 * const tables = await listFiles(directory, { extension: '.json', optional: true });
 * const runbooks = await listFiles(directory, { extension: '.yaml', recursive: true }); // ['send/alarms/a.yaml', …]
 * ```
 */
export async function listFiles(directory: string, options: GOListFilesOptions = {}): Promise<ReadonlyArray<string>> {
  const { extension, optional = false, recursive = false } = options;

  let entries: ReadonlyArray<Dirent>;
  try {
    entries = await fs.readdir(directory, { withFileTypes: true, recursive });
  } catch (error: unknown) {
    if (optional && isEnoentError(error)) return [];
    throw error;
  }

  const names: string[] = [];
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    if (extension !== undefined && !entry.name.endsWith(extension)) continue;
    names.push(recursive ? path.relative(directory, path.join(entry.parentPath, entry.name)) : entry.name);
  }

  return names.sort();
}
