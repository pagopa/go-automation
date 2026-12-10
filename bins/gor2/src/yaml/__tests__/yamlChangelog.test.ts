import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { addYamlChangelog } from '../yamlChangelog.js';

const RUNBOOK = `metadata:
  id: pn-x-Alarm # the runbook id
blocks:
  - block: common/header
  # the changelog keeps every revision
  - block: common/changelog
    vars:
      changelog:
        - date: '2026-12-01'
          author: '{{ mention("user_a") }}'
          description: 'Prima versione'
  - block: common/known-errors
`;

const ENTRY = { date: '2026-12-09', alias: 'user_b', description: 'Nuovo caso noto' };

describe('addYamlChangelog', () => {
  it('appends a line in the style of the file and keeps comments and the other blocks', () => {
    const result = addYamlChangelog(RUNBOOK, ENTRY);
    assert.equal(result.kind, 'added');
    assert.ok(result.text.includes('id: pn-x-Alarm # the runbook id'));
    assert.ok(result.text.includes('  # the changelog keeps every revision'));
    assert.ok(
      result.text.includes(
        "        - date: '2026-12-09'\n          author: '{{ mention(\"user_b\") }}'\n          description: 'Nuovo caso noto'\n  - block: common/known-errors",
      ),
    );
  });

  it('merges with the line of the same day and author, once', () => {
    const first = addYamlChangelog(RUNBOOK, { ...ENTRY, date: '2026-12-01', alias: 'user_a' });
    assert.equal(first.kind, 'merged');
    assert.ok(first.text.includes("description: 'Prima versione; Nuovo caso noto'"));
    assert.equal(addYamlChangelog(first.text, { ...ENTRY, date: '2026-12-01', alias: 'user_a' }).kind, 'unchanged');
  });

  it('adds the block when the runbook has none, and refuses a file without blocks', () => {
    const result = addYamlChangelog('blocks:\n  - block: common/header\n', ENTRY);
    assert.equal(result.kind, 'block-added');
    assert.match(result.text, /- block: common\/changelog\n {4}vars:\n {6}changelog:\n {8}- date: '2026-12-09'/);
    assert.throws(() => addYamlChangelog('metadata: {}\n', ENTRY), /no blocks/);
  });
});
