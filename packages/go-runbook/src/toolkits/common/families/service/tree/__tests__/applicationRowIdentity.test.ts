import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { logRow } from '../../../../../../__tests__/helpers/logRow.js';
import { applicationRowIdentity } from '../applicationRowIdentity.js';

const EVENT = {
  '@timestamp': '2026-12-18 03:37:58.998',
  message: '[AUD_DL_ACCEPT] FAILURE - CIE Data validation error: KO_EXC_GENERATE_CMSSIGNEDDATA',
  trace_id: 'Root=1-6b24aa96-0575131c473fe2676016ee0c',
};
const RAW = JSON.stringify({ message: EVENT.message, trace_id: EVENT.trace_id, level: 'ERROR' });

describe('applicationRowIdentity', () => {
  it('is the same for one event that two queries return with different pointers', () => {
    assert.strictEqual(
      applicationRowIdentity(logRow({ ...EVENT, '@message': RAW, '@ptr': 'scan' })),
      applicationRowIdentity(logRow({ ...EVENT, '@message': RAW, '@ptr': 'trace' })),
    );
  });

  it('is the same when one query projects the fields and the other only the raw event', () => {
    assert.strictEqual(
      applicationRowIdentity(logRow({ ...EVENT, '@ptr': 'scan' })),
      applicationRowIdentity(logRow({ '@timestamp': EVENT['@timestamp'], '@message': RAW, '@ptr': 'trace' })),
    );
  });

  it('tells apart events of another time, trace or message', () => {
    const others = [
      { ...EVENT, '@timestamp': '2026-12-18 03:37:58.999' },
      { ...EVENT, trace_id: 'Root=1-6b24aa96-000000000000000000000000' },
      { ...EVENT, message: 'missing trace_id' },
    ];
    const identities = [EVENT, ...others].map((fields) => applicationRowIdentity(logRow(fields)));
    assert.strictEqual(new Set(identities).size, identities.length);
  });

  it('tells apart two events without trace_id, or with an empty one, that share time and message', () => {
    for (const empty of [{}, { trace_id: '' }]) {
      const identities = ['1-6b24aa96-000000000000000000000001', '1-6b24aa96-000000000000000000000002'].map((trace) =>
        applicationRowIdentity(
          logRow({
            '@timestamp': EVENT['@timestamp'],
            message: 'missing trace_id',
            ...empty,
            '@message': JSON.stringify({ message: 'missing trace_id', ...empty, trace }),
          }),
        ),
      );
      assert.notStrictEqual(identities[0], identities[1]);
    }
  });

  it('reads a plain text event, also one that only looks like JSON', () => {
    for (const raw of ['FATAL ALLARM!', '{not json']) {
      const row = { '@timestamp': EVENT['@timestamp'], '@message': raw };
      assert.strictEqual(
        applicationRowIdentity(logRow({ ...row, '@ptr': 'a' })),
        applicationRowIdentity(logRow({ ...row, '@ptr': 'b' })),
      );
    }
  });

  it('falls back to the pointer only for a row without time or message', () => {
    assert.strictEqual(applicationRowIdentity(logRow({ level: 'ERROR', '@ptr': 'p1' })), 'p1');
  });
});
