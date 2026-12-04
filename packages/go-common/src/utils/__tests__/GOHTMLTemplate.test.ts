import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { GOHTMLFragment } from '../GOHTMLFragment.js';
import { escapeHtml, html, rawHtml } from '../GOHTMLTemplate.js';

// The templates below are kept on one line: Prettier would otherwise format the markup inside `html` literals.
describe('GOHTMLTemplate', () => {
  it('escapes the characters HTML interprets and nothing else', () => {
    assert.strictEqual(escapeHtml(`<b>"A" & 'B'</b>`), '&lt;b&gt;&quot;A&quot; &amp; &#039;B&#039;&lt;/b&gt;');
    assert.strictEqual(escapeHtml('plain text 123'), 'plain text 123');
    assert.strictEqual(escapeHtml(''), '');
    assert.strictEqual(escapeHtml('&amp;'), '&amp;amp;');
  });

  it('escapes interpolated text and numbers but not the literal parts', () => {
    // prettier-ignore
    const fragment = html`<td class="a">${'<script>alert("x")</script>'}</td><td>${42}</td>`;
    assert.ok(fragment instanceof GOHTMLFragment);
    assert.strictEqual(
      fragment.html,
      '<td class="a">&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;</td><td>42</td>',
    );
  });

  it('inserts fragments as they are, at any depth, without escaping them again', () => {
    // prettier-ignore
    const cell = html`<td>${'a & b'}</td>`;
    // prettier-ignore
    const table = html`<table><tr>${cell}</tr></table>`;
    assert.strictEqual(table.toString(), '<table><tr><td>a &amp; b</td></tr></table>');
    // prettier-ignore
    const head = html`<head>${rawHtml('<style>a > b {}</style>')}</head>`;
    assert.strictEqual(head.html, '<head><style>a > b {}</style></head>');
  });

  it('concatenates arrays and skips false and undefined', () => {
    const items = ['<x>', 'y'];
    const missing: string | undefined = undefined;
    // prettier-ignore
    const list = html`<ul>${items.map((item) => html`<li>${item}</li>`)}</ul>${items.length === 0 && html`<p>vuoto</p>`}${missing}`;
    assert.strictEqual(list.html, '<ul><li>&lt;x&gt;</li><li>y</li></ul>');
    assert.strictEqual(html`${[['a', rawHtml('<br>')], 1]}`.html, 'a<br>1');
  });
});
