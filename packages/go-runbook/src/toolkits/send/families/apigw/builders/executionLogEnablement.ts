import type { ApiGwAlarmConfig } from '../types/ApiGwAlarmConfig.js';
import type { ApiGwQueryProfile } from '../profiles/ApiGwQueryProfile.js';
import type { AccountLogGroup } from '../../../../common/accounts/AccountLogGroup.js';
import { isBlankLogGroup } from '../../../../common/accounts/accountLogGroups.js';

/**
 * Restituisce il log group degli execution log "effettivo": trimmato e
 * vuoto-è-assente.
 *
 * Allinea la semantica di "executionLogGroup assente"
 * fra validation e branching della pipeline. Senza questo helper si
 * usava `!== undefined` in validation e `trim() !== ''` in
 * `isExecutionLogEnabled` → casi limite incoerenti per stringa vuota o
 * whitespace.
 *
 * @param config - configurazione del runbook
 * @returns il log group trimmato, oppure `undefined` se assente/vuoto
 */
export function getEffectiveExecutionLogGroup(config: ApiGwAlarmConfig): string | AccountLogGroup | undefined {
  const raw = config.entryService?.executionLogGroup;
  if (raw === undefined || isBlankLogGroup(raw)) return undefined;
  return typeof raw === 'string' ? raw.trim() : raw;
}

/**
 * Indica se la capability ExecutionLog è abilitata per questo runbook.
 * `true` solo quando _entrambi_ sono presenti:
 *
 * - il profilo dichiara `executionLog`
 * - `entryService.executionLogGroup` è valorizzato e non vuoto
 *
 * Usato sia dal branching della pipeline in `createSendApiGwAlarmRunbook` sia
 * dalla validazione `validateKnownErrorStepRefs` per calcolare il set di
 * step ID effettivamente cablati.
 *
 * @param config - configurazione del runbook
 * @param profile - profilo risolto via `resolveApiGwQueryProfile`
 */
export function isExecutionLogEnabled(config: ApiGwAlarmConfig, profile: ApiGwQueryProfile): boolean {
  return profile.executionLog !== undefined && getEffectiveExecutionLogGroup(config) !== undefined;
}
