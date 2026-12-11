import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { contentChecks, publicationChecks, structuralChecks } from '../structure.js';
import { PAGE } from './fixturePage.js';

describe('structure', () => {
  it('finds changed headings, columns, removed rows and changed macros', () => {
    assert.deepEqual(structuralChecks(PAGE, PAGE), []);
    assert.match(
      structuralChecks(
        PAGE,
        PAGE.replace('<h2 local-id="h1">', '<h3 local-id="h1">').replace(
          '</h2><table ac:local-id="t1">',
          '</h3><table ac:local-id="t1">',
        ),
      ).join(),
      /Heading/,
    );
    assert.match(structuralChecks(PAGE, PAGE.replace('<col style="width: 100.0px;" />', '<col />')).join(), /columns/);
    assert.match(structuralChecks(PAGE, PAGE.replace(/<tr><td>.*?<\/tr>/, '')).join(), /rows removed/);
    assert.match(structuralChecks(PAGE, PAGE.replace('Attenzione', 'Nota')).join(), /Macro/);
  });

  it('counts only what the edit added', () => {
    const before = '<p>AWS/ApiGateway</p>';
    assert.deepEqual(contentChecks(before, '<p>AWS/ApiGateway e altro</p>', []), []);
    assert.deepEqual(contentChecks(before, '<p>AWS/ApiGateway e HTTPCode_Target_5XX_Count</p>', []), [
      'Adds alarm metric configuration',
    ]);
  });

  it('accepts a stored page that Confluence normalized, and wants the author mention linked', () => {
    const intended = PAGE;
    const stored = PAGE.replace(
      '<ri:user ri:account-id="acct-1" />',
      '<ri:user ri:account-id="acct-1" ri:local-id="x" />',
    );
    const view = '<a class="user-mention" data-account-id="acct-1" href="/wiki/people/acct-1">Name</a>';
    assert.deepEqual(publicationChecks(PAGE, intended, stored, view, 'acct-1'), []);
    assert.match(publicationChecks(PAGE, intended, stored, '<p>no link</p>', 'acct-1').join(), /mention/);
    assert.match(
      publicationChecks(PAGE, intended, stored.replace('Nota finale', 'Nota'), view, 'acct-1').join(),
      /visible/,
    );
  });
});
