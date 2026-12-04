/**
 * Test delle dichiarazioni di configurazione.
 *
 * Il test che conta e' l'ultimo: `getConfiguration` ricava ogni property
 * camel-casando il nome puntato del parametro e poi fa un cast **non
 * verificato**. Un campo con il nome sbagliato resta `undefined` per sempre e
 * nessun gate del monorepo se ne accorge — e' successo davvero su
 * `aws-manage-s3`, dove `--object-prefix` era dichiarato e mai letto.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { GOConfigParameterType } from '@go-automation/go-script';

import { scriptParameters } from '../config.js';
import type { SendExtendTtlConfig } from '../types/index.js';

import { readShippedConfig } from './fixtures.js';

/** Every field of the config type: the compiler refuses this object when one is missing or extra. */
const CONFIG_FIELDS: Readonly<Record<keyof SendExtendTtlConfig, true>> = {
  inputFile: true,
  awsProfiles: true,
  awsRegion: true,
  expiresDays: true,
  extend: true,
  extensionDays: true,
  strictNotFound: true,
  includeExpired: true,
  forceUnconditional: true,
  dryRun: true,
  yes: true,
  outputFile: true,
  tableName: true,
  tablePartitionKey: true,
  tableSortKey: true,
  tableTtlAttribute: true,
  accountsCore: true,
};

/** Camel-cases a dotted parameter name the way getConfiguration does. */
function derivedName(parameter: string): string {
  const [head, ...rest] = parameter.split('.');
  return [head, ...rest.map((part) => part.charAt(0).toUpperCase() + part.slice(1))].join('');
}

/** The parameter declared under a given name. */
function parameter(name: string): (typeof scriptParameters)[number] {
  const found = scriptParameters.find((candidate) => candidate.name === name);
  assert.ok(found !== undefined, `parameter '${name}' is not declared`);
  return found;
}

describe('scriptParameters', () => {
  it('requires the input file and the profile', () => {
    for (const name of ['input.file', 'aws.profiles']) {
      assert.equal(parameter(name).required, true, `${name} must be required`);
    }
  });

  it('takes the profile through aws.profiles, as every AWS script does', () => {
    assert.equal(parameter('aws.profiles').type, GOConfigParameterType.STRING_ARRAY);
  });

  it('keeps every writing flag off unless it is asked for', () => {
    for (const name of ['extend', 'dry.run', 'yes']) {
      assert.equal(parameter(name).type, GOConfigParameterType.BOOL, `${name} must be a flag`);
      assert.equal(parameter(name).defaultValue, false, `${name} must default to off`);
      assert.notEqual(parameter(name).required, true, `${name} must not be required`);
    }
  });

  it('declares no flag that deletes', () => {
    // This only ever sets one attribute on rows that already exist. Nothing
    // here removes an item or creates one.
    const deleting = ['delete', 'remove', 'purge', 'prune', 'truncate'];
    const offenders = scriptParameters
      .map((candidate) => candidate.name)
      .filter((name) => name.split('.').some((segment) => deleting.includes(segment.toLowerCase())));

    assert.deepEqual(offenders, []);
  });

  it('leaves the selection window with no default, so it is computed', () => {
    // A default here would be a number nobody recomputed this month, which is
    // exactly the hand-worked value the script exists to replace.
    assert.equal(parameter('expires.days').defaultValue, undefined);
    assert.notEqual(parameter('expires.days').required, true);
  });

  it('defaults the extension to the 365 days the procedure uses', () => {
    assert.equal(parameter('extension.days').defaultValue, 365);
  });

  it('refuses a non-positive window or extension', () => {
    for (const name of ['expires.days', 'extension.days']) {
      const validator = parameter(name).validator;
      assert.ok(validator !== undefined, `${name} must be validated`);
      assert.notEqual(validator(0), true, `${name} must refuse zero`);
      assert.notEqual(validator(-1), true, `${name} must refuse a negative`);
      assert.equal(validator(1), true);
    }
  });

  it('uses initialisms for aliases, never whole words', () => {
    const forbidden = ['name', 'type', 'filter', 'path', 'output', 'queue', 'env', 'table', 'input', 'days'];
    for (const candidate of scriptParameters) {
      for (const alias of candidate.aliases ?? []) {
        assert.ok(!forbidden.includes(alias), `alias '${alias}' of ${candidate.name} is a whole word`);
      }
    }
  });

  it('declares every alias exactly once', () => {
    const aliases = scriptParameters.flatMap((candidate) => candidate.aliases ?? []);

    assert.equal(new Set(aliases).size, aliases.length);
  });

  it('gives every resource parameter a shipped value and no default', () => {
    const shipped = readShippedConfig() as unknown as Record<string, Record<string, unknown>>;

    for (const candidate of scriptParameters.filter((entry) => entry.group === 'Resources')) {
      assert.equal(candidate.defaultValue, undefined, `${candidate.name} must not default`);
      const [group, key] = candidate.name.split('.');
      assert.ok(group !== undefined && key !== undefined);
      const section = shipped[group];
      assert.ok(section !== undefined, `config.json has no '${group}' section`);
      assert.ok(key in section, `config.json is missing ${candidate.name}`);
    }
  });

  it('groups every resource name under Resources', () => {
    const operational = [
      'input.file',
      'aws.profiles',
      'aws.region',
      'expires.days',
      'extend',
      'extension.days',
      'strict.not.found',
      'include.expired',
      'force.unconditional',
      'dry.run',
      'yes',
      'output.file',
    ];
    for (const candidate of scriptParameters) {
      const expected = operational.includes(candidate.name) ? undefined : 'Resources';
      assert.equal(candidate.group, expected, `${candidate.name} is in the wrong group`);
    }
  });

  it('matches every declared parameter to a field of the config type', () => {
    // Derived mechanically from the declarations, so renaming a field without
    // renaming the parameter fails here instead of silently reading undefined.
    const derived = scriptParameters.map((candidate) => derivedName(candidate.name)).sort();
    const fields = Object.keys(CONFIG_FIELDS).sort();

    assert.deepEqual(derived, fields);
  });
});
