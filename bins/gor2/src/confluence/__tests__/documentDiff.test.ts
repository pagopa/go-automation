import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { confirmationHash, documentDiff } from '../documentDiff.js';
import { PAGE } from './fixturePage.js';

describe('documentDiff', () => {
  it('shows changed lines under their section, and references and macros removed', () => {
    const after = PAGE.replace('Nota finale', 'Nota aggiornata').replace(
      /<ac:structured-macro.*?<\/ac:structured-macro>/,
      '',
    );
    const diff = documentDiff(PAGE, after);
    assert.match(diff.text, /@@ Casi noti\n {2}Riavviare il servizio\n- Nota finale\n- Info\n\+ Nota aggiornata/);
    assert.match(diff.text, /@@ macros\n- info Attenzione Info/);
    assert.equal(diff.removed, 2);
    assert.equal(diff.added, 1);
  });

  it('keeps a long change whole', () => {
    const long = 'x'.repeat(6000);
    assert.ok(documentDiff(PAGE, PAGE.replace('Nota finale', long)).text.includes(long));
  });

  it('binds the hash to page, version, base, account and body', () => {
    const parts = { pageId: '1', baseVersion: 3, baseSha256: 'a', accountId: 'acct', bodySha256: 'b' };
    const hash = confirmationHash(parts);
    assert.notEqual(hash, confirmationHash({ ...parts, baseVersion: 4 }));
    assert.notEqual(hash, confirmationHash({ ...parts, accountId: 'other' }));
    assert.notEqual(hash, confirmationHash({ ...parts, bodySha256: 'c' }));
  });
});
