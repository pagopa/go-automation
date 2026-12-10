import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as path from 'node:path';

import { GOBinaryFileImporter } from '@pagopa/go-common/importers';

import { INVENTORY_DIR } from '../../constants.js';
import type { ManifestRegistration } from '../../types/ManifestRegistration.js';
import { applyManifestRegistration } from '../manifestRegistration.js';

async function manifest(product: string): Promise<string> {
  const file = path.join(INVENTORY_DIR, product, 'manifest.ts');
  return (await new GOBinaryFileImporter({ inputPath: file }).import())?.toString('utf8') ?? '';
}

const REGISTRATION: ManifestRegistration = {
  key: 'pn-foo-BAR-ApiGwAlarm',
  constName: 'FOO_BAR_API_GW_ALARM_REGISTRATION',
  product: 'SEND',
  family: 'apigw',
};

describe('applyManifestRegistration', () => {
  it('wires import and entry into the family block, keeping every existing line', async () => {
    const source = await manifest('send');
    const { content, changed } = applyManifestRegistration(source, REGISTRATION);
    assert.strictEqual(changed, true);
    assert.match(
      content,
      /\.\/apigw\/[^']+\/registration\.js';\nimport \{ FOO_BAR_API_GW_ALARM_REGISTRATION \} from '\.\/apigw\/pn-foo-BAR-ApiGwAlarm\/registration\.js';\n\/\/ Lambda/,
    );
    const arrayStart = content.indexOf('export const SEND_MANIFEST');
    const entry = content.indexOf('  FOO_BAR_API_GW_ALARM_REGISTRATION,\n', arrayStart);
    assert.ok(entry > arrayStart && entry < content.indexOf('  // Lambda\n', arrayStart));
    for (const line of source.split('\n')) assert.ok(content.includes(line), line);
  });

  it('opens the block of a family without runbooks, and is idempotent', async () => {
    const source = await manifest('send');
    const fresh = { ...REGISTRATION, key: 'pn-new', constName: 'NEW_REGISTRATION', family: 'newfamily' };
    const once = applyManifestRegistration(source, fresh);
    assert.match(once.content, /\/\/ newfamily\nimport \{ NEW_REGISTRATION \}/);
    assert.ok(once.content.includes('  // newfamily\n  NEW_REGISTRATION,\n];'));
    assert.deepStrictEqual(applyManifestRegistration(once.content, fresh), { content: once.content, changed: false });
  });

  it('completes a half-wired manifest without duplicating the import', async () => {
    const wired = applyManifestRegistration(await manifest('send'), REGISTRATION).content;
    const half = wired.replace(`  ${REGISTRATION.constName},\n`, '');
    const { content, changed } = applyManifestRegistration(half, REGISTRATION);
    assert.strictEqual(changed, true);
    assert.strictEqual([...content.matchAll(/import \{ FOO_BAR_API_GW_ALARM_REGISTRATION \}/g)].length, 1);
    assert.ok(content.includes(`  ${REGISTRATION.constName},\n`));
  });

  it('rejects a constant another runbook exports, and registers a suffix of an existing one', async () => {
    const interop = await manifest('interop');
    const existing = /import \{ (\w+) \} from '\.\/apigw\/([^/]+)\/registration\.js';/.exec(interop);
    assert.ok(existing?.[1] !== undefined);
    assert.throws(
      () =>
        applyManifestRegistration(interop, {
          ...REGISTRATION,
          product: 'INTEROP',
          key: 'another',
          constName: existing[1] ?? '',
        }),
      /already imports/,
    );
    const suffix = {
      ...REGISTRATION,
      product: 'INTEROP',
      key: 'x',
      constName: (existing[1] ?? '').replace(/^[A-Z0-9]+_/, ''),
    };
    assert.strictEqual(applyManifestRegistration(interop, suffix).changed, true);
  });
});
