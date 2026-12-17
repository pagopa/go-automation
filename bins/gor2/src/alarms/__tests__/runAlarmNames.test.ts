import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import * as path from 'node:path';

import { RunStore } from '../../run/RunStore.js';
import { runAlarmNames } from '../runAlarmNames.js';

describe('runAlarmNames', () => {
  it('prefers the runbook scaffold created to the one open found, and is empty without either', async () => {
    const dir = await realpath(await mkdtemp(path.join(tmpdir(), 'gor2-alarms-')));
    assert.deepEqual(await runAlarmNames(dir), []);
    await RunStore.writeJson(dir, 'code.json', { alarmNames: ['x-errors-prod'] });
    assert.deepEqual(await runAlarmNames(dir), ['x-errors-prod']);
    await RunStore.writeJson(dir, 'scaffold.json', { aliases: ['y-errors-prod', 'y-errors-att'] });
    assert.deepEqual(await runAlarmNames(dir), ['y-errors-prod', 'y-errors-att']);
  });
});
