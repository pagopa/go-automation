import assert from 'node:assert/strict';
import * as path from 'node:path';
import { describe, it } from 'node:test';

import { useTempDir } from '../../__tests__/helpers/createTempDir.js';
import { listFiles } from '../GODirectoryListing.js';

describe('listFiles', () => {
  const tmp = useTempDir('go-directory-listing-');

  it('lists the regular files, sorted, leaving subdirectories out', async () => {
    await tmp.write('b.json', '');
    await tmp.write('a.json', '');
    await tmp.write('notes.txt', '');
    await tmp.write('nested/c.json', '');

    assert.deepEqual(await listFiles(tmp.path), ['a.json', 'b.json', 'notes.txt']);
  });

  it('keeps only the files with the requested extension', async () => {
    await tmp.write('a.json', '');
    await tmp.write('a.json.bak', '');
    await tmp.write('notes.txt', '');

    assert.deepEqual(await listFiles(tmp.path, { extension: '.json' }), ['a.json']);
  });

  it('with recursive, lists the files of the subdirectories too, as paths relative to the directory', async () => {
    await tmp.write('b.yaml', '');
    await tmp.write('send/alarms/a.yaml', '');
    await tmp.write('send/notes.txt', '');
    await tmp.write('empty/.keep', '');

    assert.deepEqual(await listFiles(tmp.path, { extension: '.yaml', recursive: true }), [
      'b.yaml',
      path.join('send', 'alarms', 'a.yaml'),
    ]);
  });

  it('reads a missing directory as empty only when it is optional', async () => {
    const missing = tmp.file('missing');

    assert.deepEqual(await listFiles(missing, { optional: true }), []);
    await assert.rejects(listFiles(missing), { code: 'ENOENT' });
  });

  it('throws any other read error even when the directory is optional', async () => {
    const notADirectory = await tmp.write('file', '');

    await assert.rejects(listFiles(notADirectory, { optional: true }), { code: 'ENOTDIR' });
  });
});
