/**
 * File List Exporter Options
 */

import type { GOFileLineFormatter } from './GOFileLineFormatter.js';

/**
 * Options for the file list exporter
 * @template TItem - The type of items to export; plain strings by default
 */
export interface GOFileListExporterOptions<TItem = string> {
  /** Output file path */
  readonly outputPath: string;

  /** File encoding (default: utf8) */
  readonly encoding?: BufferEncoding;

  /** Skip invalid items instead of throwing errors */
  readonly skipInvalidItems?: boolean;

  /** Line separator (default: \n) */
  readonly lineSeparator?: string;

  readonly formatLine?: GOFileLineFormatter<TItem>;
}
