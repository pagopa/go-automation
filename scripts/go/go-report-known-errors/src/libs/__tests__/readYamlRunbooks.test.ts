import assert from 'node:assert/strict';
import * as path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { parseYamlRunbook, readYamlRunbooks } from '../readYamlRunbooks.js';

const RUNBOOKS_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '__fixtures__', 'runbooks');

describe('readYamlRunbooks', () => {
  it('reads the runbooks of the folder, recursively, without defaults and files that are not runbooks, with variables replaced', async () => {
    const runbooks = await readYamlRunbooks(RUNBOOKS_DIR);

    assert.deepEqual(
      runbooks.map(({ id }) => id),
      ['pn-paired-Alarm'],
    );
    const [runbook] = runbooks;
    assert.equal(runbook?.folderProduct, 'SEND');
    assert.equal(runbook?.isAlarm, true);
    assert.deepEqual(runbook?.alarmNames, ['pn-paired-Alarm', 'pn-paired-Alarm-2']);
    assert.deepEqual(runbook?.knownErrors, [
      {
        code: 'SEND_LAMBDA_PPA_ONE',
        title: 'Uno',
        description: 'Primo errore',
        resolution: 'Nessuna azione',
      },
      {
        code: 'SEND_LAMBDA_PPA_DOC',
        title: undefined,
        description: 'Solo documentato {{ unknown_var }}',
        resolution: 'Avvisare il prodotto',
      },
    ]);
    assert.equal(runbook?.hasSharedReferences, true);
  });
});

describe('parseYamlRunbook', () => {
  it('takes the known errors of the runbook variables when the block has none', () => {
    const runbook = parseYamlRunbook({
      metadata: { id: 'inherited' },
      variables: { known_errors: [{ code: 'SEND_APIGW_I_ONE' }, { title: 'no code' }] },
      blocks: [{ block: 'common/known-errors' }, { block: 'common/footer', vars: { known_errors: [{ code: 'X' }] } }],
    });

    assert.deepEqual(
      runbook?.knownErrors.map(({ code }) => code),
      ['SEND_APIGW_I_ONE'],
    );
    assert.equal(runbook?.hasSharedReferences, false);
    assert.equal(runbook?.folderProduct, undefined);
    assert.equal(runbook?.isAlarm, false);
  });

  it('returns undefined for a document without metadata.id or blocks', () => {
    assert.equal(parseYamlRunbook({ metadata: { id: 'x' } }), undefined);
    assert.equal(parseYamlRunbook({ blocks: [] }), undefined);
    assert.equal(parseYamlRunbook('text'), undefined);
  });
});
