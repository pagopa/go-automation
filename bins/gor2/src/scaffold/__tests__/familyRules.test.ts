import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import type { ScaffoldField } from '../../types/ScaffoldField.js';
import type { ScaffoldRender } from '../../types/ScaffoldRender.js';
import { FAMILY_RULES, alarmNamesOf, renderField } from '../familyRules.js';

function field(render: ScaffoldRender): ScaffoldField {
  return { flag: 'f', property: 'p', kind: 'property', required: true, pattern: /.*/, render };
}

describe('familyRules', () => {
  it('renders each kind of field as TypeScript', () => {
    assert.strictEqual(renderField(field('string'), "it's"), "'it\\'s'");
    assert.strictEqual(renderField(field('list'), 'prod,att'), "['prod', 'att']");
    assert.strictEqual(renderField(field('record'), 'prod=a,test=b'), "{ prod: 'a', test: 'b' }");
    assert.strictEqual(renderField(field('k8sAlarmName'), '{key}'), '(runbookKey, _environment) => `${runbookKey}`');
    assert.strictEqual(
      renderField(field('apiGwAlarmName'), 'api-{env}-5xx'),
      '(environment) => `api-${environment}-5xx`',
    );
    assert.strictEqual(renderField(field('apiGwAlarmName'), 'api-5xx'), "() => 'api-5xx'");
  });

  it('accepts API Gateway ids as environment=id entries separated by commas', () => {
    const pattern = FAMILY_RULES.find((rule) => rule.product === 'INTEROP' && rule.family === 'apigw')?.fields.find(
      (entry) => entry.flag === 'api-gw-ids',
    )?.pattern;
    assert.ok(pattern);
    for (const value of ['prod=a1', 'prod=a1,att=b2,test=c3']) assert.ok(pattern.test(value), value);
    for (const value of ['', 'prod=', 'uat=a1', 'prod=a1,', 'prod=A1']) assert.ok(!pattern.test(value), value);
  });

  it('expands an alarm name pattern once per distinct name', () => {
    assert.deepStrictEqual(alarmNamesOf('{key}-{env}', 'k', ['prod', 'att']), ['k-prod', 'k-att']);
    assert.deepStrictEqual(alarmNamesOf('{key}', 'k', ['prod', 'att']), ['k']);
  });

  it('derives the variable prefix and log group from the service name', () => {
    const rule = FAMILY_RULES.find((candidate) => candidate.product === 'SEND' && candidate.family === 'lambda');
    const values = { lambda: 'pn-FooLambda' };
    const derived = rule?.fields.map((candidate) => candidate.derive?.(values));
    assert.deepStrictEqual(derived, [undefined, 'fooLambda', '/aws/lambda/pn-FooLambda']);
  });
});
