import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  alarmEnvironment,
  genericAlarmName,
  isWatchtowerEnvironment,
  watchtowerEnvironmentsOf,
} from '../alarmNames.js';

const INTEROP = ['Produzione', 'Collaudo', 'Attestazione', 'Catalog'];
const SEND = ['Produzione', 'UAT', 'BuildingBlock'];

describe('alarmNames', () => {
  it('finds the environment at the end, in the middle or repeated', () => {
    for (const [name, environment] of [
      ['k8s-interop-be-notifier-errors-prod', 'prod'],
      ['interop-api-1.0-test-apigw-5xx', 'test'],
      ['interop-auth-server-att-apigw-4xx-low-requests', 'att'],
      ['interop-att-eservices-att-apigw-4xx', 'att'],
      ['interop-safe-storage-completed-tasks-prod-message-age-prod', 'prod'],
      ['k8s-interop-be-jwt-audit-analytics-writer-errors-dev-analytics', 'dev'],
    ] as const) {
      assert.equal(alarmEnvironment(name), environment, name);
    }
  });

  it('gives no environment to a generic name, to a word that contains one, or to two different environments', () => {
    for (const name of [
      'frontend-assets-apigw-5xx',
      'k8s-interop-be-notifier-errors',
      'k8s-interop-be-attribute-registry-product-errors',
      'alarm-prod-to-test',
    ]) {
      assert.equal(alarmEnvironment(name), undefined, name);
    }
  });

  it('gives the same generic form to the siblings and to the name that covers them', () => {
    const forms = ['interop-api-1.0-prod-apigw-5xx', 'interop-api-1.0-att-apigw-5xx', 'interop-api-1.0-apigw-5xx'].map(
      genericAlarmName,
    );
    assert.equal(new Set(forms).size, 1);
    assert.notEqual(genericAlarmName('interop-auth-server-att-apigw-4xx-low-requests'), forms[0]);
    assert.equal(genericAlarmName('interop-jwt-x-test-message-age-test'), 'interop-jwt-x-message-age');
  });

  it('translates the environment of the name into the one Watchtower uses', () => {
    assert.deepEqual(watchtowerEnvironmentsOf('k8s-interop-be-notifier-errors-prod', INTEROP), ['Produzione']);
    assert.deepEqual(watchtowerEnvironmentsOf('interop-api-1.0-test-apigw-5xx', INTEROP), ['Collaudo']);
    assert.deepEqual(watchtowerEnvironmentsOf('interop-att-eservices-att-apigw-4xx', INTEROP), ['Attestazione']);
    assert.deepEqual(watchtowerEnvironmentsOf('spidhub-uat-saml-check-alarm', SEND), ['UAT']);
    assert.deepEqual(
      watchtowerEnvironmentsOf('k8s-interop-public-catalog-strapi-errors-prod-public-catalog', INTEROP),
      ['Catalog'],
    );
  });

  it('keeps every environment for a generic name and for an environment the product does not have', () => {
    assert.deepEqual(watchtowerEnvironmentsOf('frontend-assets-apigw-5xx', INTEROP), INTEROP);
    assert.deepEqual(watchtowerEnvironmentsOf('pn-ec-cucumber-test-queue-HasOldMessage', SEND), SEND);
  });

  it('recognizes an environment by its Watchtower name or by its short one', () => {
    assert.ok(isWatchtowerEnvironment('Collaudo', 'test'));
    assert.ok(isWatchtowerEnvironment('Collaudo', 'COLLAUDO'));
    assert.ok(isWatchtowerEnvironment('prod', 'PROD'));
    assert.ok(!isWatchtowerEnvironment('Collaudo', 'att'));
  });
});
