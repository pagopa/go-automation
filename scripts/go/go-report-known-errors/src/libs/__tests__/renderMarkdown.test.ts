import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { ProductReport } from '../../types/index.js';
import { renderMarkdown } from '../renderMarkdown.js';

const EMPTY: ProductReport = {
  product: 'SEND',
  totals: { goRunbook: 2, yaml: 1, watchtower: 3, inAll: 1 },
  missingInYaml: [],
  missingInWatchtower: [],
  runbooksWithoutYaml: [],
  yamlWithoutRunbook: [],
  extraInYaml: [],
  extraInWatchtower: [],
  v1Count: 4,
  unclassifiedCount: 1,
  differences: [],
  linkIssues: [],
  formIssues: [],
};

describe('renderMarkdown', () => {
  it('writes the totals and says when there is nothing to report', () => {
    const markdown = renderMarkdown({ schemaVersion: 1, generatedAt: 'ora', products: [EMPTY] });

    assert.match(markdown, /^# Errori noti: go-runbook, YAML e Watchtower\n\nGenerato il ora\./u);
    assert.match(
      markdown,
      /\n## SEND\n\n\| go-runbook \| YAML \| Watchtower \| In tutte e tre \|\n.*\n\| 2 \| 1 \| 3 \| 1 \|/u,
    );
    assert.match(markdown, /codice `V1-`: 4; contenitori «Da classificare»: 1\./u);
    assert.match(markdown, /Nessuna differenza\./u);
    assert.match(markdown, /Nessun legame mancante o in più\./u);
    assert.match(markdown, /Nessun errore di forma\./u);
    assert.doesNotMatch(markdown, /####/u);
  });

  it('escapes a pipe of a code in the differences table, and only there', () => {
    const markdown = renderMarkdown({
      schemaVersion: 1,
      generatedAt: 'ora',
      products: [
        {
          ...EMPTY,
          differences: [
            {
              code: 'bad|code',
              field: 'title',
              values: [
                { source: 'yaml', runbook: 'rb-a', text: 'Uno' },
                { source: 'watchtower', runbook: undefined, text: 'Due' },
              ],
            },
          ],
          formIssues: [{ source: 'yaml', code: 'bad|code', runbook: 'rb-a', reason: 'non è nella forma' }],
        },
      ],
    });

    assert.match(markdown, /\n\| `bad\\\|code` \| Titolo \| /u);
    assert.match(markdown, /\n- YAML `bad\|code` \(rb-a\)/u);
  });

  it('lists what is missing, more, different, the links and the form errors', () => {
    const markdown = renderMarkdown({
      schemaVersion: 1,
      generatedAt: 'ora',
      products: [
        {
          ...EMPTY,
          missingInYaml: [{ code: 'SEND_A_B_C', runbook: 'rb-a' }],
          missingInWatchtower: [{ code: 'SEND_A_B_D', runbook: 'rb-a' }],
          runbooksWithoutYaml: ['rb-b'],
          yamlWithoutRunbook: ['yaml-only'],
          extraInYaml: [{ code: 'SEND_A_B_E', runbook: 'yaml-a' }],
          extraInWatchtower: ['SEND_A_B_OLD'],
          differences: [
            {
              code: 'SEND_A_B_C',
              field: 'resolution',
              values: [
                { source: 'goRunbook', runbook: undefined, text: 'a | b <uuid> & c ![x](http://e) $5' },
                { source: 'yaml', runbook: 'rb-a', text: 'riga 1\nriga 2' },
                { source: 'watchtower', runbook: undefined, text: '' },
              ],
            },
          ],
          linkIssues: [
            { code: 'SEND_A_B_C', missingAlarms: ['alarm-a'], missingRunbooks: ['rb-a'], extraAlarms: ['alarm-x'] },
            { code: 'SEND_A_B_D', missingAlarms: [], missingRunbooks: [], extraAlarms: ['alarm-y'] },
          ],
          formIssues: [
            { source: 'yaml', code: undefined, runbook: 'yaml-a', reason: 'elenca errori noti con riferimenti comuni' },
            { source: 'watchtower', code: 'bad', runbook: undefined, reason: 'non è nella forma' },
          ],
        },
      ],
    });

    assert.match(
      markdown,
      /#### Codici di go-runbook che mancano nel YAML del loro runbook \(1\)\n\n- `SEND_A_B_C` — rb-a/u,
    );
    assert.match(markdown, /#### Codici di go-runbook che mancano in Watchtower \(1\)\n\n- `SEND_A_B_D` — rb-a/u);
    assert.match(markdown, /#### Runbook di go-runbook senza YAML \(1\)\n\n- rb-b/u);
    assert.match(markdown, /#### YAML senza un runbook in go-runbook \(1\)\n\n- yaml-only/u);
    assert.match(markdown, /- `SEND_A_B_E` — yaml-a/u);
    assert.match(markdown, /- `SEND_A_B_OLD`/u);
    assert.ok(
      markdown.includes(
        '| `SEND_A_B_C` | Risoluzione | **go-runbook:** a \\| b &lt;uuid&gt; &amp; c \\!&#91;x&#93;&#40;http://e&#41; \\$5<br>' +
          '**YAML (rb-a):** riga 1<br>riga 2<br>**Watchtower:** — |',
      ),
    );
    assert.match(
      markdown,
      /- `SEND_A_B_C`; non legato agli allarmi alarm-a; non legato ai runbook rb-a; legato ad allarmi che il runbook non ha: alarm-x/u,
    );
    assert.match(markdown, /- `SEND_A_B_D`; legato ad allarmi che il runbook non ha: alarm-y\n/u);
    assert.match(markdown, /- YAML \(yaml-a\): elenca errori noti con riferimenti comuni/u);
    assert.match(markdown, /- Watchtower `bad`: non è nella forma/u);
  });
});
