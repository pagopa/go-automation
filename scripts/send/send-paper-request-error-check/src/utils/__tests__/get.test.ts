import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { extractIun } from '../get.js';

describe('extractIun', () => {
  const iun = 'ABCD-EFGH-1234';

  it('estrae lo IUN dai requestId con prefisso IUN_', () => {
    assert.equal(extractIun(`PREPARE_ANALOG_DOMICILE.IUN_${iun}.ATTEMPT_1`), iun);
    assert.equal(extractIun(`IUN_${iun}.PCRETRY_0`), iun);
    assert.equal(extractIun(`IUN_${iun}`), iun);
  });

  it('ignora il prefisso di errore prima del requestId', () => {
    assert.equal(extractIun(`SAFE_STORAGE_ERROR - PREPARE_ANALOG_DOMICILE.IUN_${iun}.ATTEMPT_1`), iun);
  });

  it('accetta lo IUN puro, anche seguito da altri campi', () => {
    assert.equal(extractIun(iun), iun);
    assert.equal(extractIun(`  ${iun}  `), iun);
    assert.equal(extractIun(`${iun}|extra`), iun);
    assert.equal(extractIun(`${iun},PN_AAR-uuid.pdf`), iun);
  });

  it('restituisce una stringa vuota per righe vuote o di commento', () => {
    assert.equal(extractIun(undefined), '');
    assert.equal(extractIun(''), '');
    assert.equal(extractIun('   '), '');
    assert.equal(extractIun(`# ${iun}`), '');
  });
});
