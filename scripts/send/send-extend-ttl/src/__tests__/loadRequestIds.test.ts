/**
 * Test della lettura degli id.
 *
 * La deduplica e' il punto: l'estensione somma alla TTL gia' presente, quindi
 * una riga ripetuta vale due anni. Oggi l'unica difesa e' il `sort -u` di una
 * pipeline shell che l'operatore deve ricordarsi di scrivere.
 */

import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';

import { loadRequestIds } from '../libs/loadRequestIds.js';

/** Scrive un file temporaneo e lo legge. */
async function loadFrom(content: string): Promise<ReturnType<typeof loadRequestIds>> {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'send-extend-ttl-'));
  const file = path.join(directory, 'input.txt');
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- percorso costruito dalla mkdtemp di questo test.
  await fs.writeFile(file, content, 'utf8');
  try {
    return await loadRequestIds(file);
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
}

const A = 'PREPARE_ANALOG_DOMICILE.IUN_HUXP-RQLA-KRUX-202312-K-1.RECINDEX_0.ATTEMPT_1';
const B = 'PREPARE_ANALOG_DOMICILE.IUN_LDRG-YXKL-QKGJ-202407-G-1.RECINDEX_0.ATTEMPT_0';

describe('loadRequestIds', () => {
  it('reads one id per line', async () => {
    const { requestIds, duplicates } = await loadFrom(`${A}\n${B}\n`);

    assert.deepEqual([...requestIds], [A, B]);
    assert.equal(duplicates, 0);
  });

  it('drops a repeated id and says how many it dropped', async () => {
    const { requestIds, duplicates } = await loadFrom(`${A}\n${B}\n${A}\n${A}\n`);

    assert.deepEqual([...requestIds], [A, B]);
    assert.equal(duplicates, 2);
  });

  it('keeps the order the file gave, so a run reads like its input', async () => {
    const { requestIds } = await loadFrom(`${B}\n${A}\n`);

    assert.deepEqual([...requestIds], [B, A]);
  });

  it('takes the first column of a semicolon CSV, quotes included', async () => {
    const { requestIds } = await loadFrom(`"requestid";"iun"\n${A};HUXP-RQLA-KRUX-202312-K-1\n`);

    assert.deepEqual([...requestIds], ['requestid', A]);
  });

  it('takes the first column of a comma CSV too', async () => {
    const { requestIds } = await loadFrom(`${A},HUXP-RQLA-KRUX-202312-K-1\n`);

    assert.deepEqual([...requestIds], [A]);
  });

  it('survives CRLF, which a supplied CSV carries', async () => {
    const { requestIds } = await loadFrom(`${A}\r\n${B}\r\n`);

    assert.deepEqual([...requestIds], [A, B]);
  });

  it('ignores blank lines rather than turning them into ids', async () => {
    const { requestIds } = await loadFrom(`${A}\n\n   \n${B}\n`);

    assert.deepEqual([...requestIds], [A, B]);
  });

  it('skips the known attemptid,iun header, however it is cased, quoted or separated', async () => {
    for (const header of ['attemptid,iun', 'AttemptId;IUN', '"attemptid","iun"\r']) {
      const { requestIds } = await loadFrom(`${header}\n${A},IUN_X\n`);

      assert.deepEqual([...requestIds], [A]);
    }
  });

  it('keeps any other header row instead of guessing it away', async () => {
    // It comes back `not-found` from the table, which is visible. A filter
    // that guessed wrong would drop a real shipment in silence.
    const { requestIds } = await loadFrom(`attemptid\n${A}\n`);

    assert.equal(requestIds[0], 'attemptid');
  });

  it('says so when the file holds nothing usable', async () => {
    await assert.rejects(loadFrom('\n\n   \n'), /holds no request id/);
  });

  it('says so when the file is not there', async () => {
    await assert.rejects(loadRequestIds('/nowhere/input.txt'), /is missing/);
  });
});
