import type { CodeModel } from '../types/CodeModel.js';
import type { KnownCase } from '../types/KnownCase.js';
import type { YamlAlignment } from '../types/YamlAlignment.js';

/**
 * Lines up the known errors of a YAML runbook with the catalog of the local go-runbook, with the rules of go-runbooks:
 * a case without `automated: false` is automated. Every catalog code must be in the YAML, every catalog code in the
 * YAML must be automated, every automated code must be in the catalog.
 * Complexity: O(N + M) over the cases and the catalog codes.
 *
 * @param cases - The known cases of the YAML
 * @param code - The local catalog runbook
 * @returns The differences
 */
export function yamlAlignment(cases: ReadonlyArray<KnownCase>, code: CodeModel): YamlAlignment {
  const catalog = new Set(code.status === 'registered' ? code.knownErrors.map((error) => error.code) : []);
  const declared = new Set<string>();
  const shouldBeAutomated: string[] = [];
  const automatedNotInCatalog: string[] = [];
  for (const known of cases) {
    if (known.code === undefined) continue;
    declared.add(known.code);
    const automated = known.automated !== false;
    if (!automated && catalog.has(known.code)) shouldBeAutomated.push(known.code);
    if (automated && !catalog.has(known.code)) automatedNotInCatalog.push(known.code);
  }
  return {
    paired: code.status === 'registered',
    missingInYaml: [...catalog].filter((known) => !declared.has(known)),
    shouldBeAutomated,
    automatedNotInCatalog,
  };
}
