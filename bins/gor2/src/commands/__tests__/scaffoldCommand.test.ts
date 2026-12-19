import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import * as path from 'node:path';

import { RUN_MANIFEST, RunStore } from '../../run/RunStore.js';
import { listRunbookFolders } from '../../scaffold/inventory.js';
import type { Dossier } from '../../types/Dossier.js';
import { scaffoldCommand } from '../scaffoldCommand.js';

const URL = 'https://example.atlassian.net/wiki/pages/viewpage.action?pageId=1';

const DOSSIER: Dossier = {
  source: { kind: 'confluence', ref: '1', title: 't' },
  alarm: { name: 'pn-delivery-B2B-ApiGwAlarm', environments: [] },
  resources: { logGroups: [], lambdas: [], apis: [], services: ['pn-delivery'], downstreams: [] },
  knownCases: [],
  changelog: [],
};

async function run(): Promise<string> {
  const dir = await realpath(await mkdtemp(path.join(tmpdir(), 'gor2-scaffold-')));
  await RunStore.writeJson(dir, RUN_MANIFEST, { runId: 'r', source: { kind: 'confluence', pageId: '1' } });
  await RunStore.writeJson(dir, 'dossier.json', DOSSIER);
  return dir;
}

async function plainDonor(product: string, family: string): Promise<string> {
  const donor = (await listRunbookFolders()).find((f) => f.product === product && f.family === family && f.plain);
  assert.ok(donor !== undefined, `${product} ${family}`);
  return donor.key;
}

async function preview(dir: string, name: string): Promise<string> {
  return RunStore.readText(dir, path.join('scaffold-preview', name));
}

describe('scaffoldCommand', () => {
  it('proposes plain donors when --from is missing', async () => {
    const result = await scaffoldCommand(await run(), {}, {});
    const proposals = result['proposals'] as ReadonlyArray<{
      readonly from: string;
      readonly needs: ReadonlyArray<string>;
    }>;
    assert.strictEqual(proposals.length, 3);
    assert.ok(proposals.every((proposal) => proposal.needs.length > 0));
  });

  it('previews a SEND apigw copy with the new key, fields, page and only shared known errors', async () => {
    const dir = await run();
    const from = 'pn-delivery-push-B2B-ApiGwAlarm';
    const result = await scaffoldCommand(
      dir,
      {
        from,
        key: 'pn-foo-B2B-ApiGwAlarm',
        service: 'pn-foo',
        account: 'confinfo',
        'api-account': 'core',
        'api-log-group': 'prod=pn-foo-logs-prod,uat=pn-foo-logs-uat',
        'confluence-url': URL,
        'dry-run': 'true',
      },
      {},
    );
    assert.deepStrictEqual(result['aliases'], ['pn-foo-B2B-ApiGwAlarm']);
    const services = await preview(dir, 'knownServices.ts');
    for (const property of [
      "name: 'pn-foo'",
      "varPrefix: 'foo'",
      "logGroup: { account: SEND_ACCOUNTS.confinfo, name: '/aws/ecs/pn-foo' }",
    ]) {
      assert.ok(services.includes(property), property);
    }
    assert.match(
      services,
      /API_GW_LOG_GROUP: AccountLogGroup = \{\s*account: SEND_ACCOUNTS\.core,\s*name: \{ prod: 'pn-foo-logs-prod', uat: 'pn-foo-logs-uat' \},?\s*\}/,
    );
    assert.doesNotMatch(services, /executionLogGroup/);
    assert.match(services, /REACHABLE_SERVICES: ReadonlyArray<apigw\.ApiGwService> = \[\]/);
    assert.match(await preview(dir, 'registration.ts'), /export const FOO_B2B_API_GW_ALARM_REGISTRATION/);
    const runbook = await preview(dir, 'runbook.ts');
    assert.match(runbook, /version: '1\.0\.0'/);
    assert.ok(!runbook.includes(from));
    assert.doesNotMatch(runbook, /atlassian\.net\/wiki\/(?!pages\/viewpage\.action\?pageId=1)/);
  });

  it('reports as leftovers only the donor values the new runbook did not ask for', async () => {
    const fields = {
      from: 'pn-mandate-acceptance-failure-tech-Alarm',
      account: 'core',
      'confluence-url': URL,
      'dry-run': 'true',
    };
    const same = await scaffoldCommand(
      await run(),
      { ...fields, key: 'pn-mandate-foo-Alarm', service: 'pn-mandate' },
      {},
    );
    assert.deepStrictEqual(same['leftovers'], {});
    for (const service of ['pn-foo', 'pn-mandate-foo']) {
      const other = await scaffoldCommand(await run(), { ...fields, key: `${service}-Alarm`, service }, {});
      assert.ok(Object.keys(other['leftovers'] as Record<string, unknown>).includes('mandate'), service);
    }
  });

  it('asks the execution log group of the new API only when the copied runbook reads one, and its account', async () => {
    const fields = {
      key: 'pn-foo-IO-ApiGwAlarm',
      service: 'pn-foo',
      account: 'core',
      'api-account': 'core',
      'api-log-group': 'prod=pn-foo-logs-prod,uat=pn-foo-logs-uat',
      'confluence-url': URL,
      'dry-run': 'true',
    };
    await assert.rejects(
      scaffoldCommand(await run(), { ...fields, from: 'pn-delivery-IO_EXP-ApiGwAlarm' }, {}),
      /needs --api-execution-log-group/,
    );
    await assert.rejects(
      scaffoldCommand(
        await run(),
        { ...fields, from: 'pn-delivery-push-B2B-ApiGwAlarm', 'api-execution-log-group': 'prod=a,uat=b' },
        {},
      ),
      /has no executionLogGroup/,
    );
    await assert.rejects(
      scaffoldCommand(await run(), { ...fields, from: 'pn-delivery-push-B2B-ApiGwAlarm', account: 'prod' }, {}),
      /needs --account core\|confinfo/,
    );
    const dir = await run();
    await scaffoldCommand(
      dir,
      { ...fields, from: 'pn-delivery-IO_EXP-ApiGwAlarm', 'api-execution-log-group': 'prod=exec-prod,uat=exec-uat' },
      {},
    );
    const services = await preview(dir, 'knownServices.ts');
    assert.match(
      services,
      /executionLogGroup: \{\s*account: SEND_ACCOUNTS\.core,\s*name: \{ prod: 'exec-prod', uat: 'exec-uat' \},?\s*\}/,
    );
    assert.doesNotMatch(services, /DELIVERY_API_GW_EXECUTION_LOG_GROUP/);
  });

  it('previews a SEND lambda copy from a donor without downstreams, replacing the previous preview', async () => {
    const dir = await run();
    const lambdaFields = {
      key: 'pn-fooLambda-LogInvocationErrors-Alarm',
      lambda: 'pn-fooLambda',
      account: 'core',
      'confluence-url': URL,
      'dry-run': 'true',
    };
    await scaffoldCommand(dir, { ...lambdaFields, from: 'pn-tokenExchangeLambda-LogInvocationErrors-Alarm' }, {});
    assert.ok(await RunStore.has(dir, 'scaffold-preview/downstreamErrorPatterns.ts'));
    await scaffoldCommand(dir, { ...lambdaFields, from: 'pn-jwtAuthorizerLambda-LogInvocationErrors-Alarm' }, {});
    const services = await preview(dir, 'knownServices.ts');
    assert.ok(services.includes("'pn-fooLambda'") && !services.includes('DOWNSTREAMS'));
    assert.equal(await RunStore.has(dir, 'scaffold-preview/downstreamErrorPatterns.ts'), false);
  });

  it('previews a SEND lambda whose alarm and log group have a name of their own in each environment', async () => {
    const dir = await run();
    const result = await scaffoldCommand(
      dir,
      {
        from: 'pn-jwtAuthorizerLambda-LogInvocationErrors-Alarm',
        key: 'pn-fooLambda-LogInvocationErrors-Alarm',
        lambda: 'pn-fooLambda',
        account: 'core',
        'alarm-name': 'pn-fooLambda-{env}-LogInvocationErrors-Alarm',
        'log-group': 'prod=/aws/lambda/pn-fooLambda-prod,uat=/aws/lambda/pn-fooLambda-uat',
        'confluence-url': URL,
        'dry-run': 'true',
      },
      {},
    );
    const aliases = ['pn-fooLambda-prod-LogInvocationErrors-Alarm', 'pn-fooLambda-uat-LogInvocationErrors-Alarm'];
    assert.deepStrictEqual(result['aliases'], aliases);
    const registration = await preview(dir, 'registration.ts');
    assert.ok(aliases.every((alias) => registration.includes(`'${alias}'`)));
    assert.match(
      await preview(dir, 'knownServices.ts'),
      /name: \{ prod: '\/aws\/lambda\/pn-fooLambda-prod', uat: '\/aws\/lambda\/pn-fooLambda-uat' \}/,
    );
  });

  it('does not keep the alarm names of a SEND donor that lists them by environment without --alarm-name', async () => {
    const dir = await run();
    const key = 'pn-fooLambda-LogInvocationErrors-Alarm';
    const result = await scaffoldCommand(
      dir,
      {
        from: 'pn-Warning-Notification-Dispatcher-lambda-LogInvocationErrors-Alarm',
        key,
        lambda: 'pn-fooLambda',
        account: 'core',
        'confluence-url': URL,
        'dry-run': 'true',
      },
      {},
    );
    assert.deepStrictEqual(result['aliases'], [key]);
    const registration = await preview(dir, 'registration.ts');
    assert.match(registration, /const KEY = 'pn-fooLambda-LogInvocationErrors-Alarm';/);
    assert.match(registration, /alarmNames: \[KEY\]/);
    assert.doesNotMatch(registration, /Warning-Notification-Dispatcher/);
  });

  it('previews an INTEROP k8s copy with the alarm names of each environment', async () => {
    const dir = await run();
    const result = await scaffoldCommand(
      dir,
      {
        from: await plainDonor('INTEROP', 'k8s'),
        key: 'k8s-interop-be-foo-errors',
        'pod-app': 'interop-be-foo',
        'confluence-url': URL,
        'dry-run': 'true',
      },
      {},
    );
    assert.deepStrictEqual(result['aliases'], [
      'k8s-interop-be-foo-errors-prod',
      'k8s-interop-be-foo-errors-att',
      'k8s-interop-be-foo-errors-test',
    ]);
    const definition = await preview(dir, 'alarmDefinition.ts');
    assert.ok(definition.includes("podApp: 'interop-be-foo'") && definition.includes("varPrefix: 'foo'"));
  });

  it('previews an INTEROP apigw copy with ids per environment and its alarm naming', async () => {
    const dir = await run();
    const result = await scaffoldCommand(
      dir,
      {
        from: await plainDonor('INTEROP', 'apigw'),
        key: 'interop-foo-apigw-5xx',
        service: 'interop-be-foo',
        'api-gw-profile': 'interop-foo-5xx',
        'api-gw-ids': 'prod=aaa,att=bbb,test=ccc',
        'alarm-name': 'interop-foo-{env}-5xx',
        'confluence-url': URL,
        'dry-run': 'true',
      },
      {},
    );
    assert.deepStrictEqual(result['aliases'], ['interop-foo-prod-5xx', 'interop-foo-att-5xx', 'interop-foo-test-5xx']);
    const definition = await preview(dir, 'alarmDefinition.ts');
    assert.match(definition, /apiGwIds: \{ prod: 'aaa', att: 'bbb', test: 'ccc' \}/);
    assert.match(definition, /alarmName: \(environment\) => `interop-foo-\$\{environment\}-5xx`/);
  });

  it('refuses a taken key, a missing family field and a donor with files of its own', async () => {
    const dir = await run();
    const folders = await listRunbookFolders();
    const donor = 'pn-delivery-push-B2B-ApiGwAlarm';
    await assert.rejects(
      scaffoldCommand(
        dir,
        {
          from: donor,
          key: donor,
          service: 'pn-x',
          account: 'core',
          'api-account': 'core',
          'api-log-group': 'prod=x,uat=y',
          'confluence-url': URL,
        },
        {},
      ),
      /already a key or alarm name/,
    );
    await assert.rejects(
      scaffoldCommand(dir, { from: donor, key: 'pn-new-x', 'confluence-url': URL }, {}),
      /needs --service/,
    );
    const special = folders.find((f) => f.product === 'SEND' && f.family === 'apigw' && !f.plain)?.key ?? '';
    await assert.rejects(scaffoldCommand(dir, { from: special, key: 'pn-new-x' }, {}), /files of its own/);
  });
});
