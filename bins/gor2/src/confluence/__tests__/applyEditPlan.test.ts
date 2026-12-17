import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { applyEditPlan, parseEditPlan } from '../applyEditPlan.js';
import { storageText } from '../storage.js';
import { AUTHOR, PAGE } from './fixturePage.js';

function apply(
  operations: unknown[],
  revision = 'Corretta la risoluzione del timeout',
  author = AUTHOR,
): ReturnType<typeof applyEditPlan> {
  return applyEditPlan(PAGE, parseEditPlan({ operations, revision }), author, ['sso_example-profile', 'SEND-X-001']);
}

describe('applyEditPlan', () => {
  it('replaces text written with entities, without touching anything else', () => {
    const result = apply([{ op: 'replace', node: 'p1', find: 'l’authorizer', replace: 'il `pn-x-authorizer`' }]);
    assert.ok(result.body.includes('Timeout verso il <code>pn-x-authorizer</code></p>'));
    assert.equal(result.body.slice(0, 120), PAGE.slice(0, 120));
    assert.deepEqual(result.changes[0], {
      op: 'replace',
      target: 'p1',
      before: 'Timeout verso l’authorizer',
      after: 'Timeout verso il pn-x-authorizer',
    });
  });

  it('refuses a text that is missing, repeated or crosses a formatting tag', () => {
    assert.throws(() => apply([{ op: 'replace', node: 'p1', find: 'assente', replace: 'x' }]), /not found/);
    assert.throws(() => apply([{ op: 'replace', node: 'p2', find: 'Riavviare il', replace: 'x' }]), /crosses/);
    assert.throws(() => apply([{ op: 'replace', node: 'p9', find: 'x', replace: 'y' }]), /0 matches/);
  });

  it('replaces the occurrence asked for, when the text is repeated across tags', () => {
    const page = PAGE.replace(
      '<p local-id="p3">Nota finale</p>',
      '<p local-id="p3">Allarme <code>pn-x-prod-Alarm</code> della lambda <code>pn-x</code></p>',
    );
    const plan = (occurrence?: number): ReturnType<typeof parseEditPlan> =>
      parseEditPlan({
        operations: [{ op: 'replace', node: 'p3', find: 'pn-x', replace: 'pn-x-prod', occurrence }],
        revision: 'x',
      });
    assert.ok(
      applyEditPlan(page, plan(2), AUTHOR, []).body.includes(
        'Allarme <code>pn-x-prod-Alarm</code> della lambda <code>pn-x-prod</code>',
      ),
    );
    assert.throws(() => applyEditPlan(page, plan(), AUTHOR, []), /occurs more than once/);
    assert.throws(() => applyEditPlan(page, plan(3), AUTHOR, []), /occurs only 2 times/);
    assert.throws(() => plan(0), /an integer from 1/);
  });

  it('points a link pasted as a URL to a section of the same page', () => {
    const page = PAGE.replace(
      '<p local-id="p3">Nota finale</p>',
      '<p local-id="p3">andare a <a href="https://example.atlassian.net/wiki/pages/1#Casi-noti">Casi noti</a>.</p>',
    );
    const operation = { op: 'link-to-section', node: 'p3', link: 'Casi noti', section: 'Casi noti' };
    const result = applyEditPlan(page, parseEditPlan({ operations: [operation], revision: 'x' }), AUTHOR, []);
    assert.ok(
      result.body.includes(
        'andare a <ac:link ac:anchor="Casi-noti"><ac:link-body>Casi noti</ac:link-body></ac:link>.</p>',
      ),
    );
  });

  it('points a link copied from another page to a section of the same page', () => {
    const page = PAGE.replace(
      '<p local-id="p3">Nota finale</p>',
      '<p local-id="p3">Vedi <ac:link ac:local-id="l1" ac:anchor="Casi-noti"><ri:page ri:content-title="Altra pagina" />' +
        '<ac:link-body><u>Casi noti</u></ac:link-body></ac:link> e <ac:link><ri:page ri:content-title="Altra" />' +
        '<ac:link-body>Altra</ac:link-body></ac:link>.</p>',
    );
    const plan = (operation: Record<string, string>): ReturnType<typeof parseEditPlan> =>
      parseEditPlan({ operations: [{ op: 'link-to-section', node: 'p3', ...operation }], revision: 'x' });
    const kept = applyEditPlan(page, plan({ link: 'Casi noti', section: 'Casi noti' }), AUTHOR, []);
    assert.ok(
      kept.body.includes(
        'Vedi <ac:link ac:local-id="l1" ac:anchor="Casi-noti"><ac:link-body><u>Casi noti</u></ac:link-body></ac:link> e <ac:link><ri:page ri:content-title="Altra" />',
      ),
    );
    const renamed = applyEditPlan(
      page,
      plan({ link: 'Altra', section: 'Revisioni', text: 'Le revisioni' }),
      AUTHOR,
      [],
    );
    assert.ok(
      renamed.body.includes(' e <ac:link ac:anchor="Revisioni"><ac:link-body>Le revisioni</ac:link-body></ac:link>.'),
    );
    assert.throws(() => applyEditPlan(page, plan({ link: 'Casi noti', section: 'Assente' }), AUTHOR, []), /0 headings/);
    assert.throws(() => applyEditPlan(page, plan({ link: 'Nessuno', section: 'Casi noti' }), AUTHOR, []), /0 matches/);
  });

  it('replaces the text of a code block as it is, without escaping it', () => {
    const code =
      '<ac:structured-macro ac:name="code" ac:local-id="q1"><ac:parameter ac:name="language">graphql</ac:parameter>' +
      "<ac:plain-text-body><![CDATA[# LG: /aws/ecs/pn-x\nfilter @message like 'ERROR' & @x < 2]]></ac:plain-text-body></ac:structured-macro>";
    const page = PAGE.replace('<p local-id="p3">', `${code}<p local-id="p3">`);
    const plan = (replace: string): ReturnType<typeof parseEditPlan> =>
      parseEditPlan({ operations: [{ op: 'replace', node: 'q1', find: '/aws/ecs/pn-x', replace }], revision: 'x' });
    const result = applyEditPlan(page, plan('/aws/lambda/pn-x & <y>'), AUTHOR, []);
    assert.ok(result.body.includes("<![CDATA[# LG: /aws/lambda/pn-x & <y>\nfilter @message like 'ERROR' & @x < 2]]>"));
    assert.throws(() => applyEditPlan(page, plan('a]]>b'), AUTHOR, []), /code block/);
    assert.throws(
      () =>
        applyEditPlan(
          page,
          parseEditPlan({
            operations: [{ op: 'replace', node: 'q1', find: 'graphql# LG', replace: 'x' }],
            revision: 'x',
          }),
          AUTHOR,
          [],
        ),
      /crosses/,
    );
  });

  it('sets a cell by header after checking its text, and appends a row with the table columns', () => {
    const result = apply([
      {
        op: 'set-cell',
        table: 't1',
        row: 1,
        column: 'Risoluzione',
        expect: 'Riavviare il servizio',
        text: 'Riavviare\n- poi verificare',
      },
      { op: 'append-row', table: 'Casi noti', cells: ['Errore nuovo', 'Risoluzione non documentata'] },
    ]);
    assert.ok(result.body.includes('<td><p>Riavviare</p><ul><li><p>poi verificare</p></li></ul></td>'));
    assert.ok(
      result.body.includes('<tr><td><p>Errore nuovo</p></td><td><p>Risoluzione non documentata</p></td></tr></tbody>'),
    );
    assert.throws(
      () => apply([{ op: 'set-cell', table: 't1', row: 1, column: 'Risoluzione', expect: 'altro', text: 'x' }]),
      /reads/,
    );
    assert.throws(() => apply([{ op: 'append-row', table: 't1', cells: ['solo una'] }]), /2 columns/);
  });

  it('inserts after a paragraph and removes a node as a declared removal, exempt from the structure check', () => {
    const result = apply([
      { op: 'insert-after', node: 'p3', expect: 'Nota finale', text: 'Altra nota' },
      { op: 'remove-node', node: 'm1', expect: 'Attenzione Info' },
    ]);
    assert.ok(result.body.includes('<p local-id="p3">Nota finale</p><p>Altra nota</p><h2'));
    assert.equal(result.body.includes('ac:name="info"'), false);
  });

  it('adds the changelog line, or merges it with the line of the same day and author', () => {
    const added = apply([]);
    assert.equal(added.changelog, 'added');
    assert.ok(
      added.body.endsWith(
        '<tr><th><p><strong>09/12/2026</strong></p></th><td><p><ac:link><ri:user ri:account-id="acct-2" /></ac:link></p></td><td><p>Corretta la risoluzione del timeout</p></td></tr></tbody></table>',
      ),
    );
    const merged = apply([], 'Aggiunto un caso', { accountId: 'acct-1', date: '01/12/2026' });
    assert.equal(merged.changelog, 'merged');
    assert.ok(merged.body.includes('<td><p>Prima versione; Aggiunto un caso</p></td>'));
  });

  it('adds the standard section when the page has no changelog', () => {
    const page = '<p local-id="p1">Testo</p>';
    const result = applyEditPlan(page, parseEditPlan({ operations: [], revision: 'Prima revisione' }), AUTHOR, []);
    assert.equal(result.changelog, 'section-added');
    assert.match(storageText(result.body), /Revisioni 09\/12\/2026 Prima revisione$/);
  });

  it('refuses profiles, account ids and known error codes the edit would add', () => {
    assert.throws(
      () => apply([{ op: 'replace', node: 'p3', find: 'finale', replace: 'con sso_example-profile' }]),
      /local paths|forbidden/,
    );
    assert.throws(() => apply([{ op: 'replace', node: 'p3', find: 'finale', replace: '123456789012' }]), /account ids/);
    assert.throws(
      () => apply([{ op: 'replace', node: 'p3', find: 'finale', replace: 'SEND-X-001' }]),
      /forbidden term/,
    );
  });

  it('checks the shape of the plan', () => {
    assert.throws(() => parseEditPlan({ operations: [], revision: '' }), /revision/);
    assert.throws(() => parseEditPlan({ operations: [{ op: 'rewrite' }], revision: 'x' }), /op:/);
    assert.throws(
      () =>
        parseEditPlan({
          operations: [{ op: 'set-cell', table: 't', row: 0, column: 'c', expect: '', text: 'x' }],
          revision: 'x',
        }),
      /row/,
    );
  });
});
