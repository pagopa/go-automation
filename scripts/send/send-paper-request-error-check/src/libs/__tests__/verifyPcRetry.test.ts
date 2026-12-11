import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { normalizeBaseRequestId } from '../verifyPcRetry.js';

describe('normalizeBaseRequestId', () => {
  const base = 'PREPARE_ANALOG_DOMICILE.IUN_ABCD-EFGH-1234.RECINDEX_0.ATTEMPT_0';

  it('lascia invariato un requestId già normalizzato', () => {
    assert.equal(normalizeBaseRequestId(base), base);
  });

  it('toglie il suffisso PCRETRY finale', () => {
    assert.equal(normalizeBaseRequestId(`${base}.PCRETRY_0`), base);
    assert.equal(normalizeBaseRequestId(`${base}.PCRETRY_12`), base);
  });

  it('toglie il prefisso di errore e gli spazi', () => {
    assert.equal(normalizeBaseRequestId(`  SAFE_STORAGE_ERROR - ${base}.PCRETRY_1  `), base);
  });

  it('non tocca un PCRETRY che non è in fondo', () => {
    assert.equal(normalizeBaseRequestId(`${base}.PCRETRY_0.EXTRA`), `${base}.PCRETRY_0.EXTRA`);
  });
});
