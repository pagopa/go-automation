import { canonicalLogGroup } from '../dossier/resourceNames.js';
import type { CodeModel } from '../types/CodeModel.js';
import type { Dossier } from '../types/Dossier.js';
import type { Drift } from '../types/Drift.js';

/**
 * Compares what the source documents with what the catalog runbook does. Cases are matched by code, or by normalized
 * title when the source has no code; resources by canonical name. With no catalog runbook every source case is
 * "only in source".
 *
 * @param dossier - The source, normalized
 * @param code - The code model
 * @returns The differences
 */
export function computeDrift(dossier: Dossier, code: CodeModel): Drift {
  const resources = resourceDrift(dossier, code);
  const unpaired =
    dossier.knownCases.length > 0 && dossier.knownCases.every((knownCase) => knownCase.code === undefined);
  if (unpaired && code.knownErrors.length > 0) {
    return {
      casesOnlyInSource: [],
      casesOnlyInCode: [],
      automationMismatch: [],
      ...resources,
      casesToPair: { source: dossier.knownCases.length, code: code.knownErrors.length },
    };
  }
  const codesInCode = new Set(code.knownErrors.map((error) => error.code));
  const titlesInCode = new Set(code.knownErrors.map((error) => normalize(error.title)));
  const codesInSource = new Set<string>();
  const titlesInSource = new Set<string>();
  const casesOnlyInSource: string[] = [];
  const automationMismatch: string[] = [];
  for (const knownCase of dossier.knownCases) {
    titlesInSource.add(normalize(knownCase.title));
    if (knownCase.code !== undefined) codesInSource.add(knownCase.code);
    const inCode =
      knownCase.code === undefined ? titlesInCode.has(normalize(knownCase.title)) : codesInCode.has(knownCase.code);
    const label = knownCase.code ?? knownCase.title;
    if (!inCode) casesOnlyInSource.push(label);
    if (knownCase.automated !== undefined && knownCase.automated !== inCode) automationMismatch.push(label);
  }
  const casesOnlyInCode = code.knownErrors
    .filter((error) => !codesInSource.has(error.code) && !titlesInSource.has(normalize(error.title)))
    .map((error) => error.code);
  return { casesOnlyInSource, casesOnlyInCode, automationMismatch, ...resources };
}

function resourceDrift(
  dossier: Dossier,
  code: CodeModel,
): Pick<Drift, 'logGroupsOnlyInSource' | 'logGroupsOnlyInCode' | 'lambdasOnlyInSource' | 'lambdasOnlyInCode'> {
  const sourceGroups = new Set(dossier.resources.logGroups.map(canonicalLogGroup));
  const codeGroups = new Set(code.resources.logGroups.map(canonicalLogGroup));
  const sourceLambdas = new Set(dossier.resources.lambdas);
  const codeLambdas = new Set(code.resources.lambdas);
  const registered = code.status === 'registered';
  return {
    logGroupsOnlyInSource: registered ? difference(sourceGroups, codeGroups) : [],
    logGroupsOnlyInCode: difference(codeGroups, sourceGroups),
    lambdasOnlyInSource: registered ? difference(sourceLambdas, codeLambdas) : [],
    lambdasOnlyInCode: difference(codeLambdas, sourceLambdas),
  };
}

function difference(left: ReadonlySet<string>, right: ReadonlySet<string>): string[] {
  return [...left].filter((value) => !right.has(value)).sort();
}

function normalize(value: string): string {
  return value.toLowerCase().replace(/\s+/g, ' ').trim();
}
