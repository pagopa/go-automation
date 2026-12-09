/**
 * Test della ricerca dei file che la mappa delle tabelle non dichiara.
 *
 * Il loader legge una tabella sia dalla cartella dell'ambiente sia da quella
 * condivisa: la ricerca deve guardare le stesse due, altrimenti un file
 * non dichiarato nella cartella condivisa non fa mai fallire `--strict`.
 */

import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';

import { findUnconfiguredFiles } from '../libs/findUnconfiguredFiles.js';

import { makeTable } from './fixtures.js';

describe('findUnconfiguredFiles', () => {
  it('looks in the environment directory and in the shared one', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'send-sync-unconf-'));
    for (const directory of [
      path.join(root, 'test', '_conf', 'core', 'dynamodb'),
      path.join(root, '_conf', 'core', 'dynamodb'),
    ]) {
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- percorso costruito dalla mkdtemp di questo test.
      await fs.mkdir(directory, { recursive: true });
    }
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- percorso costruito dalla mkdtemp di questo test.
    await fs.writeFile(path.join(root, 'test', '_conf', 'core', 'dynamodb', 'pn-Env.json'), '');
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- percorso costruito dalla mkdtemp di questo test.
    await fs.writeFile(path.join(root, '_conf', 'core', 'dynamodb', 'pn-Shared.json'), '');
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- percorso costruito dalla mkdtemp di questo test.
    await fs.writeFile(path.join(root, '_conf', 'core', 'dynamodb', 'pn-Known.json'), '');

    const found = await findUnconfiguredFiles(
      { configPath: root, env: 'test', confDir: '_conf', dynamodbDir: 'dynamodb' },
      ['core'],
      [makeTable({ name: 'pn-Known', account: 'core' })],
    );

    assert.deepEqual(found.map((file) => file.name).sort(), ['pn-Env', 'pn-Shared']);
  });

  it('skips a directory that does not exist but surfaces any other read error', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'send-sync-unconf-'));
    const layout = { configPath: root, env: 'test', confDir: '_conf', dynamodbDir: 'dynamodb' };

    assert.deepEqual(await findUnconfiguredFiles(layout, ['core'], []), []);

    // eslint-disable-next-line security/detect-non-literal-fs-filename -- percorso costruito dalla mkdtemp di questo test.
    await fs.mkdir(path.join(root, 'test', '_conf', 'core'), { recursive: true });
    // Un file al posto della cartella: readdir fallisce con ENOTDIR, non ENOENT.
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- percorso costruito dalla mkdtemp di questo test.
    await fs.writeFile(path.join(root, 'test', '_conf', 'core', 'dynamodb'), '');

    await assert.rejects(findUnconfiguredFiles(layout, ['core'], []), { code: 'ENOTDIR' });
  });

  it('reports a file left in the directory of an account that does not own the table', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'send-sync-unconf-'));
    const directory = path.join(root, 'test', '_conf', 'core', 'dynamodb');
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- percorso costruito dalla mkdtemp di questo test.
    await fs.mkdir(directory, { recursive: true });
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- percorso costruito dalla mkdtemp di questo test.
    await fs.writeFile(path.join(directory, 'pn-EcAnagrafica.json'), '');

    const found = await findUnconfiguredFiles(
      { configPath: root, env: 'test', confDir: '_conf', dynamodbDir: 'dynamodb' },
      ['core'],
      [makeTable({ name: 'pn-EcAnagrafica', account: 'confinfo' })],
    );

    assert.deepEqual(
      found.map((file) => `${file.account}/${file.name}`),
      ['core/pn-EcAnagrafica'],
    );
  });
});
