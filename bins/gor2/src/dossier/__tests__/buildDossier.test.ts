import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { confluenceDossier, yamlDossier } from '../buildDossier.js';
import { storageInventory } from '../../confluence/storage.js';

const RENDERED = {
  metadata: { id: 'pn-x-ApiGwAlarm', title: 'pn-x-ApiGwAlarm' },
  sections: [
    { block: 'common/alarm-info', data: { alarm_name: 'pn-x-ApiGwAlarm', environments: ['Produzione'] } },
    {
      block: 'common/impacted-systems',
      data: { services: [{ name: 'pn-x', log_group: '/aws/ecs/pn-x' }], downstreams: [] },
    },
    {
      block: 'send/workflows/workflow-authorizer',
      data: {
        authorizer_lambda: 'pn-AuthLambda',
        authorizer_log_group: '/aws/lambda/pn-AuthLambda',
        steps: [{ log_group: '/ignored' }],
      },
    },
    {
      block: 'common/known-errors',
      data: { known_errors: [{ code: 'SEND_X_A', title: 'A', error_message: 'm', resolution: 'r', automated: true }] },
    },
    {
      block: 'common/changelog',
      data: {
        changelog: [1, 2, 3, 4].map((n) => ({
          date: `2026-01-0${String(n)}`,
          author: '@A',
          description: `d${String(n)}`,
        })),
      },
    },
  ],
};

describe('buildDossier', () => {
  it('projects the rendered YAML on alarm, resources, cases and the last changelog rows', () => {
    const dossier = yamlDossier(RENDERED, 'send/x.yaml');
    assert.equal(dossier.alarm.name, 'pn-x-ApiGwAlarm');
    assert.deepEqual(dossier.alarm.environments, ['Produzione']);
    assert.deepEqual(dossier.resources.logGroups, ['/aws/ecs/pn-x', '/aws/lambda/pn-AuthLambda']);
    assert.deepEqual(dossier.resources.lambdas, ['pn-AuthLambda']);
    assert.deepEqual(dossier.resources.services, ['pn-x']);
    assert.deepEqual(dossier.knownCases, [
      { code: 'SEND_X_A', title: 'A', errorMessage: 'm', resolution: 'r', automated: true },
    ]);
    assert.deepEqual(
      dossier.changelog.map((entry) => entry.description),
      ['d2', 'd3', 'd4'],
    );
  });

  it('reads the known cases table and the names written in a Confluence page', () => {
    const html =
      '<h2>Revisioni</h2><table><tbody><tr><td>2026-01-01</td><td>@A</td><td>Prima versione</td></tr></tbody></table>' +
      '<h2>Casi noti</h2><table><tbody><tr><th>Messaggio</th><th>Descrizione</th><th>Risoluzione</th></tr>' +
      '<tr><td>Read timed out</td><td>Timeout</td><td>Attendere</td></tr></tbody></table>' +
      '<p local-id="p1">Log group /aws/lambda/pn-AuthLambda</p>';
    const dossier = confluenceDossier(
      { id: '1', title: ' pn-x-ApiGwAlarm ', version: { number: 2 } },
      storageInventory(html),
    );
    assert.equal(dossier.alarm.name, 'pn-x-ApiGwAlarm');
    assert.deepEqual(dossier.knownCases, [
      { title: 'Timeout', errorMessage: 'Read timed out', resolution: 'Attendere' },
    ]);
    assert.deepEqual(dossier.resources.lambdas, ['pn-AuthLambda']);
    assert.deepEqual(dossier.changelog, [{ date: '2026-01-01', author: '@A', description: 'Prima versione' }]);
  });
});
