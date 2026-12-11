import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { accountDataError, constPrefixOf, keyError, varPrefixOf } from '../naming.js';

describe('naming', () => {
  it('accepts plain keys and rejects spaces, slashes and dangling separators', () => {
    assert.strictEqual(keyError('pn-delivery-B2B-ApiGwAlarm'), undefined);
    for (const key of ['', 'a b', 'a/b', '-a', 'a-']) assert.notStrictEqual(keyError(key), undefined, key);
  });

  it('derives constant and variable prefixes', () => {
    assert.strictEqual(constPrefixOf('pn-delivery-B2B-ApiGwAlarm'), 'DELIVERY_B2B_API_GW_ALARM');
    assert.strictEqual(constPrefixOf('2fa-check'), 'RUNBOOK_2FA_CHECK');
    assert.strictEqual(varPrefixOf('pn-external-channel'), 'externalChannel');
    assert.strictEqual(varPrefixOf('interop-be-agreement-process'), 'agreementProcess');
    assert.strictEqual(varPrefixOf('pn-FooLambda'), 'fooLambda');
  });

  it('accepts synthetic account ids and rejects real-looking ones and profile names', () => {
    assert.strictEqual(accountDataError(new Map([['a.ts', '000000000000 123456789012 1731499200000']])), undefined);
    assert.match(accountDataError(new Map([['a.ts', 'arn:aws:logs:eu-south-1:987654321098:x']])) ?? '', /^a\.ts:/);
    assert.notStrictEqual(accountDataError(new Map([['b.ts', "profile: 'sso_pn-foo-prod'"]])), undefined);
  });
});
