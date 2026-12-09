/**
 * List Exporter Factory
 *
 * The one place that maps a `GOExportFormat` to the exporter that writes it,
 * so a script that lets the operator choose the format does not repeat the
 * mapping.
 */

import { GOCSVListExporter } from './csv/GOCSVListExporter.js';
import { GOFileListExporter } from './file/GOFileListExporter.js';
import type { GOListExporter } from './GOListExporter.js';
import type { GOListExporterFactoryOptions } from './GOListExporterFactoryOptions.js';
import { GOHTMLListExporter } from './html/GOHTMLListExporter.js';
import { GOJSONListExporter } from './json/GOJSONListExporter.js';

/** Delimiter of the `txt` table. */
const TXT_TABLE_DELIMITER = '\t';

/**
 * Creates the list exporter for the requested format.
 *
 * - `json`: a JSON array, pretty-printed unless `json.pretty` is false
 * - `jsonl`: one JSON object per line
 * - `csv`: comma-separated values with a header row, unless `csv` says otherwise
 * - `txt`: the `csv` table with a tab delimiter, or one line per item through
 *   `txt.formatLine` when `txt` options are given
 * - `html`: an HTML table
 *
 * Every exporter creates the parent directory of `outputPath` when it is missing.
 *
 * @param options - Output path, format and the options of each format
 * @returns The exporter for the requested format
 * @throws Error when the format is not a `GOExportFormat`
 *
 * @example
 * ```typescript
 * const exporter = createListExporter({ outputPath: 'out/report.csv', format: config.outputFormat });
 * await exporter.export(rows);
 * ```
 */
export function createListExporter<TItem extends Record<string, unknown> = Record<string, unknown>>(
  options: GOListExporterFactoryOptions<TItem>,
): GOListExporter<TItem> {
  const { outputPath, format, csv = {}, json = {}, html = {}, txt } = options;

  switch (format) {
    case 'json':
      return new GOJSONListExporter<TItem>({ pretty: true, ...json, outputPath });
    case 'jsonl':
      return new GOJSONListExporter<TItem>({ ...json, outputPath, jsonl: true });
    case 'csv':
      return new GOCSVListExporter<TItem>({ ...csv, outputPath });
    case 'txt':
      if (txt !== undefined) return new GOFileListExporter<TItem>({ ...txt, outputPath });
      return new GOCSVListExporter<TItem>({ ...csv, outputPath, delimiter: TXT_TABLE_DELIMITER });
    case 'html':
      return new GOHTMLListExporter<TItem>({ ...html, outputPath });
    default: {
      const exhaustive: never = format;
      throw new Error(`Unsupported export format: ${String(exhaustive)}`);
    }
  }
}
