import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';

import { CLI_OPTIONS } from '../../cliOptions.js';
import { SCAFFOLD_FLAGS } from '../familyRules.js';

describe('scaffold flags', () => {
  it('accepts on the command line every flag the family rules ask, the SEND accounts included', () => {
    assert.ok(['account', 'api-account', 'api-execution-log-group'].every((flag) => SCAFFOLD_FLAGS.includes(flag)));
    const missing = SCAFFOLD_FLAGS.filter((flag) => !Object.hasOwn(CLI_OPTIONS, flag));
    assert.deepEqual(missing, []);
    const { values } = parseArgs({
      args: ['--account', 'confinfo', '--api-account', 'core', '--api-execution-log-group', 'prod=a,uat=b'],
      options: CLI_OPTIONS,
    });
    assert.deepEqual(
      [values.account, values['api-account'], values['api-execution-log-group']],
      ['confinfo', 'core', 'prod=a,uat=b'],
    );
  });
});
