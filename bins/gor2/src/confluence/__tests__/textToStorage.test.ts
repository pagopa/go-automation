import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { escapeStorage, inlineToStorage, textToStorage } from '../textToStorage.js';

describe('textToStorage', () => {
  it('escapes text and keeps only code and bold as markup', () => {
    assert.equal(escapeStorage('a < b & "c"'), 'a &lt; b &amp; &quot;c&quot;');
    assert.equal(inlineToStorage('use `x<y` and **now**'), 'use <code>x&lt;y</code> and <strong>now</strong>');
  });

  it('turns lines into paragraphs and consecutive items into lists', () => {
    assert.equal(
      textToStorage('Intro\n- one\n- two\n1. first\n\nEnd'),
      '<p>Intro</p><ul><li><p>one</p></li><li><p>two</p></li></ul><ol><li><p>first</p></li></ol><p>End</p>',
    );
    assert.throws(() => textToStorage('  \n'), /Empty/);
  });
});
