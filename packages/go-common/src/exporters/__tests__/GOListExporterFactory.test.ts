import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import { describe, it } from 'node:test';

import { useTempDir } from '../../__tests__/helpers/createTempDir.js';
import { GO_EXPORT_FORMATS, type GOExportFormat } from '../GOExportFormat.js';
import { createListExporter } from '../GOListExporterFactory.js';
import type { GOListExporterFactoryOptions } from '../GOListExporterFactoryOptions.js';

const ROWS: ReadonlyArray<Record<string, unknown>> = [
  { table: 'a', missing: 3 },
  { table: 'b', missing: 0 },
];

describe('createListExporter', () => {
  const tmp = useTempDir('go-list-exporter-factory-');

  /** Exports ROWS into a directory that does not exist yet and returns what was written. */
  async function exportRows(
    format: GOExportFormat,
    options: Omit<GOListExporterFactoryOptions, 'outputPath' | 'format'> = {},
  ): Promise<string> {
    const outputPath = tmp.file('not-yet', `rows.${format}`);
    await createListExporter({ ...options, outputPath, format }).export(ROWS);
    return await fs.readFile(outputPath, 'utf8');
  }

  it('writes every format, creating the missing output directory', async () => {
    for (const format of GO_EXPORT_FORMATS) {
      assert.match(await exportRows(format), /missing/, format);
    }
  });

  it('writes json as a pretty array and jsonl one object per line', async () => {
    const json = await exportRows('json');
    assert.equal((JSON.parse(json) as unknown[]).length, 2);
    assert.match(json, /^\[\n {2}\{/);
    assert.deepEqual(
      (await exportRows('jsonl'))
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line) as unknown),
      ROWS,
    );
  });

  it('writes csv with a header, and txt as the same table separated by tabs', async () => {
    assert.equal(await exportRows('csv'), 'table,missing\na,3\nb,0\n');
    assert.equal(await exportRows('txt'), 'table\tmissing\na\t3\nb\t0\n');
  });

  it('writes txt one line per item when txt options are given', async () => {
    const written = await exportRows('txt', {
      txt: { formatLine: (row) => `${String(row['table'])} is missing ${String(row['missing'])}` },
    });

    assert.equal(written, 'a is missing 3\nb is missing 0\n');
  });

  it('hands each format its own options and ignores the others', async () => {
    const options = { csv: { columns: ['missing'], delimiter: ';' }, json: { pretty: false } };

    assert.equal(await exportRows('csv', options), 'missing\n3\n0\n');
    assert.equal(await exportRows('txt', options), 'missing\n3\n0\n');
    assert.equal(await exportRows('json', options), JSON.stringify(ROWS));
  });

  it('reports through export:error an output directory that cannot be created, in batch and stream mode', async () => {
    const occupied = await tmp.write('occupied', '');

    for (const format of ['csv', 'json', 'jsonl'] as const) {
      for (const mode of ['batch', 'stream'] as const) {
        const exporter = createListExporter({ outputPath: `${occupied}/rows.${format}`, format });
        const errors: Error[] = [];
        exporter.on('export:error', ({ error }) => {
          errors.push(error);
        });

        await assert.rejects(mode === 'batch' ? exporter.export(ROWS) : exporter.exportStream());
        assert.equal(errors.length, 1, `${format} ${mode}`);
      }
    }
  });
});
