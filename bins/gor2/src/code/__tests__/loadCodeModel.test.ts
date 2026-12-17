import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import type { Catalog } from '../../types/Catalog.js';
import type { CatalogDescriptor } from '../../types/CatalogDescriptor.js';
import { findDescriptor } from '../loadCodeModel.js';

function descriptor(key: string, alarmNames: ReadonlyArray<string>): CatalogDescriptor {
  return { key, product: 'INTEROP', kind: 'k8s', alarmNames, knownErrors: [] };
}

function catalog(descriptors: ReadonlyArray<CatalogDescriptor>): Catalog {
  const wrap = (found: CatalogDescriptor | undefined): { readonly descriptor: CatalogDescriptor } | undefined =>
    found === undefined ? undefined : { descriptor: found };
  return {
    resolveByAlarmName: (name) => wrap(descriptors.find((entry) => entry.alarmNames.includes(name))),
    resolveByKey: (key) => wrap(descriptors.find((entry) => entry.key === key)),
    listDescriptors: () => descriptors,
  };
}

describe('findDescriptor', () => {
  const full = catalog([
    descriptor('interop-api-1.0-apigw-5xx', ['interop-api-1.0-prod-apigw-5xx', 'interop-api-1.0-att-apigw-5xx']),
    descriptor('x-consumer-errors-prod', ['x-consumer-errors-prod']),
    descriptor('y-public-catalog', ['y-errors-prod-public-catalog']),
  ]);

  it('finds a runbook by alarm name, by key and by the name without or with another environment', () => {
    assert.equal(findDescriptor(full, 'interop-api-1.0-prod-apigw-5xx')?.key, 'interop-api-1.0-apigw-5xx');
    assert.equal(findDescriptor(full, 'interop-api-1.0-apigw-5xx')?.key, 'interop-api-1.0-apigw-5xx');
    assert.equal(findDescriptor(full, 'interop-api-1.0-test-apigw-5xx')?.key, 'interop-api-1.0-apigw-5xx');
    assert.equal(findDescriptor(full, 'x-consumer-errors')?.key, 'x-consumer-errors-prod');
    assert.equal(findDescriptor(full, 'unknown', 'y-public-catalog')?.key, 'y-public-catalog');
  });

  it('finds nothing for an unknown name, nor when two runbooks share the generic form', () => {
    assert.equal(findDescriptor(full, 'z-errors'), undefined);
    const twins = catalog([descriptor('x-prod', ['x-errors-prod']), descriptor('x-test', ['x-errors-test'])]);
    assert.equal(findDescriptor(twins, 'x-errors'), undefined);
  });
});
