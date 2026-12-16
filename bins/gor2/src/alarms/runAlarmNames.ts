import { RunStore } from '../run/RunStore.js';
import type { CodeModel } from '../types/CodeModel.js';
import type { ScaffoldRecord } from '../types/ScaffoldRecord.js';

/**
 * The alarm names the runbook of a run answers to, one per environment for INTEROP: those of the runbook `scaffold`
 * created, otherwise of the registered one `open` found.
 *
 * @param dir - The run folder
 * @returns The alarm names; none when the run has no runbook in the code
 */
export async function runAlarmNames(dir: string): Promise<ReadonlyArray<string>> {
  if (await RunStore.has(dir, 'scaffold.json')) {
    return (await RunStore.readJson<ScaffoldRecord>(dir, 'scaffold.json')).aliases;
  }
  return (await RunStore.has(dir, 'code.json'))
    ? (await RunStore.readJson<CodeModel>(dir, 'code.json')).alarmNames
    : [];
}
