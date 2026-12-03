/**
 * List Exporter Factory Options
 */

import type { GOCSVListExporterOptions } from './csv/GOCSVListExporterOptions.js';
import type { GOFileListExporterOptions } from './file/GOFileListExporterOptions.js';
import type { GOExportFormat } from './GOExportFormat.js';
import type { GOHTMLListExporterOptions } from './html/GOHTMLListExporterOptions.js';
import type { GOJSONListExporterOptions } from './json/GOJSONListExporterOptions.js';

/**
 * Options for `createListExporter`
 *
 * The output path and the format are the factory's; every other setting is
 * handed, per format, to the exporter that format resolves to. Options of a
 * format other than the one requested are ignored, so a caller can pass all of
 * them once and pick the format at run time.
 *
 * `txt` has two shapes: without `txt` options it is the `csv` table with a tab
 * delimiter, header included; with them it is one line per item, rendered by
 * `txt.formatLine`.
 *
 * @template TItem - The type of items to export
 */
export interface GOListExporterFactoryOptions<TItem extends Record<string, unknown> = Record<string, unknown>> {
  readonly outputPath: string;
  readonly format: GOExportFormat;
  readonly csv?: Omit<GOCSVListExporterOptions<TItem>, 'outputPath'>;
  readonly json?: Omit<GOJSONListExporterOptions<TItem>, 'outputPath' | 'jsonl'>;
  readonly html?: Omit<GOHTMLListExporterOptions<TItem>, 'outputPath'>;
  readonly txt?: Omit<GOFileListExporterOptions<TItem>, 'outputPath'> &
    Required<Pick<GOFileListExporterOptions<TItem>, 'formatLine'>>;
}
