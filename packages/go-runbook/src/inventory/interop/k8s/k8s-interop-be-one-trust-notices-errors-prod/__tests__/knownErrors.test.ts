import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { InteropPodLogScenario } from '../../../shared/__tests__/helpers/InteropPodLogScenario.js';
import { executeAlarmWithLogs, interopPodResponder } from '../../../shared/__tests__/helpers/runbookExecution.js';
import type { RunbookLogsExecution } from '../../../../../__tests__/helpers/RunbookLogsExecution.js';
import { ONE_TRUST_NOTICES_ALARM as ALARM } from '../alarmDefinition.js';
import { buildRunbook } from '../runbook.js';

const SSL = 'Error: There was an error establishing an SSL connection';

async function run(scenario: Omit<InteropPodLogScenario, 'podApp'>): Promise<RunbookLogsExecution> {
  return executeAlarmWithLogs(
    buildRunbook(),
    ALARM.runbookKey,
    interopPodResponder({ podApp: ALARM.podApp, ...scenario }),
  );
}

describe('OneTrust notices known errors', () => {
  for (const [message, expected] of [
    ['AxiosError: Request failed with status code 503', 'INTEROP_K8S_K8IBOTNEP_ONE-TRU-HTT-503'],
    ['AxiosError: Request failed with status code 502', 'INTEROP_K8S_K8IBOTNEP_ONE-TRU-HTT-502'],
    ['AxiosError: Request failed with status code 500', 'INTEROP_K8S_K8IBOTNEP_ONE-TRU-HTT-500'],
    [SSL, 'INTEROP_K8S_K8IBOTNEP_ONE-TRU-SSL-CON'],
  ] as const) {
    it(`recognizes ${expected} in the production namespace without requiring a CID`, async () => {
      const { matchedIds, queries } = await run({ messages: [message] });
      assert.deepStrictEqual(matchedIds, [expected]);
      assert.match(queries[0]?.query ?? '', /pod_namespace = "prod" and pod_app = "interop-be-one-trust-notices"/u);
    });
  }

  it('keeps the uncertain relation of the SSL error in the analysis draft', async () => {
    const { draft } = await run({ messages: [SSL] });
    assert.strictEqual(draft?.kind, 'KNOWN_CASE');
    assert.strictEqual(draft.conclusionNotes, 'Risoluzione non documentata.');
    assert.match(
      draft.errorDetails ?? '',
      /osservato su stderr; la sua relazione con l’allarme resta da approfondire/u,
    );
    assert.ok(draft.links.some(({ url }) => url === 'https://pagopa.atlassian.net/browse/PIN-6760'));
  });

  it('does not classify another service’s tracker errors as a OneTrust case', async () => {
    const { matchedIds } = await run({
      messages: ['ERROR - Unknown OneTrust error'],
      cid: 'shared-cid',
      trackerMessages: [
        'AxiosError: Request failed with status code 503',
        'AxiosError: Request failed with status code 502',
        'AxiosError: Request failed with status code 500',
        SSL,
      ],
    });
    assert.deepStrictEqual(matchedIds, []);
  });

  it('keeps generic connection failures and other statuses unknown', async () => {
    for (const message of [
      'Error: Error while connecting to OneTrust',
      'AxiosError: Request failed with status code 504',
      'AxiosError: Request failed with status code 5030',
      'TypeError: There was an error establishing an SSL connection',
      'AccessDenied',
    ]) {
      assert.deepStrictEqual((await run({ messages: [message] })).matchedIds, [], message);
    }
  });
});
