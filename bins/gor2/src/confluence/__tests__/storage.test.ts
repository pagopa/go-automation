import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { markupTokens, parseStorage, storageInventory, storageText } from '../storage.js';

const PAGE = [
  '<h2 local-id="h1">Casi noti</h2>',
  '<table ac:local-id="t1"><tbody>',
  '<tr><th><p>Messaggio</p></th><th><p>Risoluzione</p></th></tr>',
  '<tr><td local-id="c1"><p>Read timed out</p></td><td><p>Ripetere l&rsquo;invio&nbsp;</p></td></tr>',
  '</tbody></table>',
  '<p local-id="p1">Log group <code>/aws/ecs/pn-delivery</code><br/>fine</p>',
  '<ac:structured-macro ac:name="code" ac:macro-id="m1"><ac:plain-text-body><![CDATA[fields @message]]></ac:plain-text-body></ac:structured-macro>',
].join('');

describe('storage', () => {
  it('keeps the source offsets of every node', () => {
    const { nodes } = parseStorage(PAGE);
    const paragraph = nodes.find((node) => node.attrs['local-id'] === 'p1');
    assert.ok(paragraph);
    assert.equal(PAGE.slice(paragraph.start, paragraph.end).startsWith('<p local-id="p1">'), true);
    assert.equal(PAGE.slice(paragraph.end - 4, paragraph.end), '</p>');
  });

  it('refuses a document with tags closed out of order', () => {
    assert.throws(() => parseStorage('<p><strong>x</p></strong>'), /Malformed/);
    assert.throws(() => parseStorage('<p>x'), /unclosed/);
  });

  it('decodes entities and drops tags in the text', () => {
    assert.equal(storageText('<p>Ripetere l&rsquo;invio&nbsp;<br/>&#233;</p>'), 'Ripetere l’invio é');
  });

  it('reduces the page to headings, text tables and addressable nodes with their section', () => {
    const inventory = storageInventory(PAGE);
    assert.deepEqual(inventory.headings, [{ tag: 'h2', title: 'Casi noti' }]);
    assert.deepEqual(inventory.tables, [
      {
        id: 't1',
        section: 'Casi noti',
        headers: ['Messaggio', 'Risoluzione'],
        rows: [['Read timed out', 'Ripetere l’invio']],
      },
    ]);
    assert.deepEqual(inventory.macros, [{ name: 'code', id: 'm1' }]);
    assert.deepEqual(
      inventory.nodes.map((node) => [node.id, node.section, node.text]),
      [
        ['h1', undefined, 'Casi noti'],
        ['c1', 'Casi noti', 'Read timed out'],
        ['p1', 'Casi noti', 'Log group /aws/ecs/pn-delivery fine'],
        ['m1', 'Casi noti', 'fields @message'],
      ],
    );
  });

  it('finds tags with ">" in quoted values, comments and CDATA, leaving an unclosed "<" as text', () => {
    const html = '<p title="a>b">x<!-- c > d --><![CDATA[e > f]]><br/></p>';
    assert.deepStrictEqual(
      markupTokens(html).map((token) => token.text),
      ['<p title="a>b">', '<!-- c > d -->', '<![CDATA[e > f]]>', '<br/>', '</p>'],
    );
    assert.deepStrictEqual(markupTokens('a <b c="d'), []);
    assert.deepStrictEqual(
      markupTokens('a < b<i>').map((token) => token.text),
      ['< b<i>'],
    );
  });
});
