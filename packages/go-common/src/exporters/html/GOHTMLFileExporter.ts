/**
 * HTML File Exporter - Writes a complete HTML document to a file
 *
 * Unlike GOHTMLListExporter (which renders a list of objects as a table), this exporter writes a document the
 * caller has already composed, for example with the `html` template literal of `@pagopa/go-common/utils`.
 */

import type { GOHTMLFragment } from '../../utils/GOHTMLFragment.js';
import { writeFileAtomically } from '../GOAtomicFileWriter.js';
import type { GOFileExporter } from '../GOFileExporter.js';
import type { GOHTMLFileExporterOptions } from './GOHTMLFileExporterOptions.js';

/**
 * Exports a complete HTML document to a file
 *
 * @example
 * ```typescript
 * const page = html`<!DOCTYPE html><html lang="it"><body><h1>${title}</h1></body></html>`;
 * await new GOHTMLFileExporter({ outputPath: '/tmp/report.html' }).export(page);
 * ```
 */
export class GOHTMLFileExporter implements GOFileExporter<GOHTMLFragment | string> {
  constructor(private readonly options: GOHTMLFileExporterOptions) {}

  /**
   * Writes the document as it is, without transforming it.
   * The file is written into a temporary file next to the output and renamed onto the output only when complete,
   * so a failed export leaves the previous file as it was. Creates parent directories if they do not exist.
   *
   * @param document - Complete HTML document, as a fragment or as text
   */
  async export(document: GOHTMLFragment | string): Promise<void> {
    const { outputPath, encoding = 'utf-8' } = this.options;
    await writeFileAtomically(outputPath, encoding, (stream) => {
      stream.write(document.toString());
    });
  }
}
