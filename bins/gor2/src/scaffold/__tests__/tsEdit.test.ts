import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  exportedConstants,
  keepSharedKnownErrors,
  readStringProperty,
  removeConstant,
  removeProperty,
  removeUnused,
  setConstant,
  setProperty,
} from '../tsEdit.js';

const SERVICES = [
  "import type { apigw } from '../toolkits/index.js';",
  '',
  "export const API_GW_LOG_GROUP = 'old-logs';",
  '',
  'export const ENTRY_SERVICE: apigw.ApiGwService = {',
  "  name: 'pn-old',",
  "  varPrefix: 'old',",
  "  logGroup: '/aws/ecs/pn-old',",
  '};',
  '',
  'export const OTHER: apigw.ApiGwService = {',
  "  name: 'pn-other',",
  '};',
  '',
].join('\n');

const KNOWN_ERRORS = [
  "import { type KnownError } from '../engine/index.js';",
  "import { lambda } from '../toolkits/index.js';",
  "import { ECONNRESET } from './patterns.js';",
  "import { knownError, varEquals } from '../toolkits/knownErrors.js';",
  '',
  'const LOCAL = 1;',
  '',
  'export const KNOWN_ERRORS: ReadonlyArray<KnownError> = [',
  '  ...lambda.LAMBDA_RUNTIME_KNOWN_ERRORS,',
  "  knownError({ code: 'X', when: varEquals('a', ECONNRESET), times: LOCAL }),",
  '];',
  '',
].join('\n');

describe('tsEdit', () => {
  it('reads and sets a property inside the named constant only', () => {
    assert.strictEqual(readStringProperty(SERVICES, 'name', 'OTHER'), 'pn-other');
    const edited = setProperty(SERVICES, 'name', "'pn-new'", 'ENTRY_SERVICE');
    assert.strictEqual(readStringProperty(edited, 'name', 'ENTRY_SERVICE'), 'pn-new');
    assert.strictEqual(readStringProperty(edited, 'name', 'OTHER'), 'pn-other');
  });

  it('removes a property and sets, lists and removes constants', () => {
    assert.doesNotMatch(removeProperty(SERVICES, 'varPrefix'), /varPrefix/);
    assert.match(setConstant(SERVICES, 'API_GW_LOG_GROUP', "'new-logs'"), /API_GW_LOG_GROUP = 'new-logs'/);
    assert.deepStrictEqual(exportedConstants(SERVICES), ['API_GW_LOG_GROUP', 'ENTRY_SERVICE', 'OTHER']);
    assert.deepStrictEqual(exportedConstants(removeConstant(SERVICES, 'OTHER')), ['API_GW_LOG_GROUP', 'ENTRY_SERVICE']);
  });

  it('keeps only the shared known errors and drops what they no longer use', () => {
    const kept = keepSharedKnownErrors(KNOWN_ERRORS);
    assert.strictEqual(kept.removed, 1);
    assert.match(kept.source, /\.\.\.lambda\.LAMBDA_RUNTIME_KNOWN_ERRORS,/);
    assert.doesNotMatch(kept.source, /ECONNRESET|knownError\(|varEquals|LOCAL/);
    assert.match(kept.source, /import \{ type KnownError \}/);
  });

  it('rewrites a partly used import and removes a wholly unused one', () => {
    const source = ["import { a, b } from './x.js';", "import { c } from './y.js';", 'export const V = a;', ''].join(
      '\n',
    );
    assert.strictEqual(removeUnused(source), "import { a } from './x.js';\nexport const V = a;\n");
  });
});
