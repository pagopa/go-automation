/**
 * GO Report Known Errors - Main Logic Module
 *
 * Reads the known errors of the three sources, only reading, compares them and writes the report in JSON and in
 * Markdown into the output folder of the run.
 */

import { GOEnv, type GOScript } from '@go-automation/go-script';
import { GOFileListExporter, GOJSONFileExporter } from '@pagopa/go-common/exporters';
import { GOPathType } from '@pagopa/go-common/files';
import { GOHttpClient } from '@pagopa/go-common/http';
import { isNonBlankString } from '@pagopa/go-common/utils';
import { RUNBOOK_CATALOG } from '@pagopa/go-runbook/inventory';
import * as path from 'node:path';

import type { GoReportKnownErrorsConfig } from './types/GoReportKnownErrorsConfig.js';
import { buildReport } from './libs/buildReport.js';
import { readWatchtower } from './libs/readWatchtower.js';
import { readYamlRunbooks } from './libs/readYamlRunbooks.js';
import { renderMarkdown } from './libs/renderMarkdown.js';

/** The variable of the environment that holds the personal API key of Watchtower: `GO_` so that the central CLI passes it. */
const API_KEY_VARIABLE = 'GO_WATCHTOWER_API_KEY';

/** The hosts to which the API key may go over plain HTTP: only this computer, for a local Watchtower. */
const LOOPBACK_HOSTS: ReadonlySet<string> = new Set(['localhost', '127.0.0.1', '[::1]']);

/** How long a call to Watchtower may take. */
const WATCHTOWER_TIMEOUT_MS = 30_000;

/**
 * Main script execution function
 *
 * @param script - The GOScript instance for logging and paths
 */
export async function main(script: GOScript): Promise<void> {
  const config = await script.getConfiguration<GoReportKnownErrorsConfig>();
  const env = new GOEnv();
  const apiKey = env.get(API_KEY_VARIABLE);
  if (!isNonBlankString(apiKey)) {
    throw new Error(`Manca la chiave di Watchtower: impostala nella variabile d'ambiente ${API_KEY_VARIABLE}`);
  }
  const watchtowerUrl = new URL(config.watchtowerUrl);
  const isLocalHttp = watchtowerUrl.protocol === 'http:' && LOOPBACK_HOSTS.has(watchtowerUrl.hostname);
  if (watchtowerUrl.protocol !== 'https:' && !isLocalHttp) {
    throw new Error(`L'indirizzo di Watchtower deve essere https, oppure http in locale: ${watchtowerUrl.href}`);
  }
  const client = new GOHttpClient({
    baseUrl: watchtowerUrl.origin,
    defaultHeaders: { authorization: `Bearer ${apiKey}` },
    timeout: WATCHTOWER_TIMEOUT_MS,
  });

  script.logger.section('Lettura delle fonti');
  // pnpm and the central CLI run the script in its own folder: a relative path is one of the folder the command was
  // launched from, which pnpm gives in INIT_CWD and the shell in PWD.
  const runbooksDir = path.resolve(env.get('INIT_CWD') ?? env.get('PWD') ?? process.cwd(), config.runbooksDir);
  const yamlRunbooks = await readYamlRunbooks(runbooksDir);
  const descriptors = RUNBOOK_CATALOG.listDescriptors();
  const goCodes = new Set(descriptors.flatMap(({ knownErrors }) => knownErrors.map(({ code }) => code)));
  const compared = new Set([
    ...goCodes,
    ...yamlRunbooks.flatMap(({ knownErrors }) => knownErrors.map(({ code }) => code)),
  ]);
  const snapshot = await readWatchtower(
    client,
    (code) => compared.has(code),
    (code) => goCodes.has(code),
  );
  script.logger.info(
    `go-runbook: ${descriptors.length} runbook; YAML: ${yamlRunbooks.length} runbook; ` +
      `Watchtower: ${snapshot.knownErrors.length} errori noti`,
  );

  const report = buildReport(descriptors, yamlRunbooks, snapshot, new Date().toISOString());
  const jsonPath = script.paths.resolvePath('known-errors-report.json', GOPathType.OUTPUT);
  const markdownPath = script.paths.resolvePath('known-errors-report.md', GOPathType.OUTPUT);
  await new GOJSONFileExporter({ outputPath: jsonPath, pretty: true, indent: 2 }).export(report);
  await new GOFileListExporter({ outputPath: markdownPath }).export([renderMarkdown(report)]);

  script.logger.section('Resoconto');
  for (const { product, totals, missingInYaml, missingInWatchtower } of report.products) {
    script.logger.info(
      `${product}: go-runbook ${totals.goRunbook}, YAML ${totals.yaml}, Watchtower ${totals.watchtower}, ` +
        `in tutte e tre ${totals.inAll}; mancano ${missingInYaml.length} nel YAML e ${missingInWatchtower.length} ` +
        'in Watchtower',
    );
  }
  script.logger.success(`Resoconto scritto in ${markdownPath} e ${jsonPath}`);
}
