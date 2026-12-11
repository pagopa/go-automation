import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { extractIun } from '../iun.js';

describe('extractIun', () => {
  const iun = 'ABCD-EFGH-IJKL-202401-X-1';

  it('extracts the IUN after an IUN_ prefix', () => {
    assert.equal(extractIun(`PREPARE_ANALOG_DOMICILE.IUN_${iun}.ATTEMPT_1`), iun);
    assert.equal(extractIun(`IUN_${iun}.PCRETRY_0`), iun);
    assert.equal(extractIun(`IUN_${iun}.RECINDEX_0.xml`), iun);
    assert.equal(extractIun(`IUN_${iun}`), iun);
  });

  it('ignores an error prefix before the requestId', () => {
    assert.equal(extractIun(`SAFE_STORAGE_ERROR - PREPARE_ANALOG_DOMICILE.IUN_${iun}.ATTEMPT_1`), iun);
  });

  it('accepts a bare IUN, also followed by other fields', () => {
    assert.equal(extractIun(iun), iun);
    assert.equal(extractIun(`  ${iun}  `), iun);
    assert.equal(extractIun(`${iun}|2024-01-15`), iun);
    assert.equal(extractIun(`${iun},PN_AAR-uuid.pdf`), iun);
  });

  it('returns an empty string for empty input and comment lines', () => {
    assert.equal(extractIun(undefined), '');
    assert.equal(extractIun(''), '');
    assert.equal(extractIun('   '), '');
    assert.equal(extractIun(`# ${iun}`), '');
  });
});
