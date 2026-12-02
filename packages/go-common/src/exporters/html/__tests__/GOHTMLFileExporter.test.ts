import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { describe, it } from 'node:test';

import { useTempDir } from '../../../__tests__/helpers/createTempDir.js';
import { html } from '../../../utils/GOHTMLTemplate.js';
import { GOHTMLFileExporter } from '../GOHTMLFileExporter.js';

describe('GOHTMLFileExporter', () => {
  const tmp = useTempDir('go-html-file-exporter-');

  it('writes a fragment or a string as it is, creating missing directories', async () => {
    const outputPath = tmp.file('deep/nested/report.html');
    const document = html`<!DOCTYPE html>
      <html lang="it">
        <body>
          <p>${'è <ok>'}</p>
        </body>
      </html>`;

    await new GOHTMLFileExporter({ outputPath }).export(document);
    assert.strictEqual(await fs.readFile(outputPath, 'utf-8'), document.html);

    await new GOHTMLFileExporter({ outputPath }).export('<p>testo</p>');
    assert.strictEqual(await fs.readFile(outputPath, 'utf-8'), '<p>testo</p>');
    assert.deepStrictEqual(await fs.readdir(path.dirname(outputPath)), ['report.html']);
  });

  it('keeps the previous file and leaves nothing behind when the write fails', async () => {
    const outputPath = await tmp.write('failed/report.html', '<p>previous</p>');
    const unwritable = {
      toString: (): string => {
        throw new Error('render failed');
      },
    } as unknown as string;

    await assert.rejects(new GOHTMLFileExporter({ outputPath }).export(unwritable), /render failed/);

    assert.strictEqual(await fs.readFile(outputPath, 'utf-8'), '<p>previous</p>');
    assert.deepStrictEqual(await fs.readdir(path.dirname(outputPath)), ['report.html']);
  });
});
