import * as path from 'node:path';

import { GOJSONFileImporter } from '@pagopa/go-common/importers';

import { loadCodeModel } from '../code/loadCodeModel.js';
import { INVENTORY_DIR, REPO_ROOT } from '../constants.js';
import { yamlDossier } from '../dossier/buildDossier.js';
import { RunStore } from '../run/RunStore.js';
import type { ConfluencePort } from '../types/ConfluencePort.js';
import type { YamlCheckout } from '../types/YamlCheckout.js';
import { yamlAlignment } from '../yaml/yamlAlignment.js';
import { addYamlChangelog } from '../yaml/yamlChangelog.js';

const SHOWN_ERRORS = 10;
const MAX_DESCRIPTION = 300;

/**
 * `yaml-changelog`: adds the changelog line to the YAML runbook of the run, or merges it with the line of the same
 * day and author. The author is the `defaults.yaml` alias of the authenticated Confluence account.
 *
 * @param dir - The run folder
 * @param description - One line describing the change
 * @param checkout - The go-runbooks checkout
 * @param confluence - Confluence, for the authenticated account
 * @param now - The clock
 * @returns The result printed on stdout
 */
export async function yamlChangelogCommand(
  dir: string,
  description: string | undefined,
  checkout: YamlCheckout,
  confluence: Pick<ConfluencePort, 'currentUser'>,
  now: Date,
): Promise<Record<string, unknown>> {
  const message = description?.trim() ?? '';
  if (message === '' || message.length > MAX_DESCRIPTION) {
    throw new Error(`yaml-changelog needs --message, one line of 1..${String(MAX_DESCRIPTION)} characters`);
  }
  const yamlPath = await runYamlPath(dir);
  const user = await confluence.currentUser();
  const alias = await checkout.userAlias(user.accountId);
  if (alias === undefined) {
    throw new Error('The authenticated Confluence account is not in data/configs/defaults.yaml users of go-runbooks');
  }
  const { text } = await checkout.readRunbook(yamlPath);
  const result = addYamlChangelog(text, { date: isoDateInRome(now), alias, description: message });
  if (result.kind !== 'unchanged') await checkout.writeRunbook(yamlPath, result.text);
  return { ok: true, file: yamlPath, changelog: result.kind, author: alias, next: 'yaml-check' };
}

/**
 * `yaml-check`: renders and validates the final version of the YAML with go-runbooks, its known errors checked against
 * the catalog of the local go-runbook sources, then lines them up with that catalog. With `all`, `validate` covers
 * every YAML of go-runbooks, for a change to known errors several runbooks share. The CI of go-runbooks checks against
 * the go-runbook installed there: when it differs from the local one, the result says so.
 *
 * @param dir - The run folder
 * @param checkout - The go-runbooks checkout
 * @param all - Validate every YAML of go-runbooks, not only the one of the run
 * @returns The result printed on stdout
 */
export async function yamlCheckCommand(
  dir: string,
  checkout: YamlCheckout,
  all = false,
): Promise<Record<string, unknown>> {
  const yamlPath = await runYamlPath(dir);
  const { file } = await checkout.readRunbook(yamlPath);
  const rendered = await RunStore.readJson<unknown>(
    dir,
    path.relative(dir, await checkout.render(file, RunStore.fileIn(dir, 'render-final'))),
  );
  const dossier = yamlDossier(rendered, yamlPath);
  const code = await loadCodeModel(dossier.alarm.name, path.basename(file).replace(/\.ya?ml$/i, ''));
  const alignment = yamlAlignment(dossier.knownCases, code);
  const validation = await checkout.validate(all ? undefined : file, path.join(INVENTORY_DIR, 'index.ts'));
  const installed = await checkout.installedGoRunbookVersion();
  const local = await localGoRunbookVersion();
  const aligned =
    alignment.missingInYaml.length === 0 &&
    alignment.shouldBeAutomated.length === 0 &&
    alignment.automatedNotInCatalog.length === 0;
  const result = {
    ok: validation.ok && aligned,
    file: yamlPath,
    validate: { ok: validation.ok, scope: all ? 'all' : 'file', errors: validation.errors.slice(0, SHOWN_ERRORS) },
    alignment,
    parity: {
      catalog: local ?? 'unknown',
      goRunbooksCi: installed ?? 'not installed',
      ...(installed === local
        ? {}
        : {
            note: 'go-runbooks CI checks against its installed go-runbook: merge the YAML after this go-runbook release reaches go-runbooks',
          }),
    },
  };
  await RunStore.writeJson(dir, 'yaml-check.json', result);
  return result;
}

/**
 * The date of a go-runbooks changelog line: YYYY-MM-DD in Rome.
 *
 * @param now - The clock
 * @returns The date
 */
export function isoDateInRome(now: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Rome',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

async function runYamlPath(dir: string): Promise<string> {
  const manifest = await RunStore.manifest(dir);
  if (manifest.yamlPath === undefined) throw new Error('This run has no YAML runbook: it is a Confluence page');
  return manifest.yamlPath;
}

async function localGoRunbookVersion(): Promise<string | undefined> {
  const manifest = await new GOJSONFileImporter<{ readonly version?: string }>({
    inputPath: path.join(REPO_ROOT, 'packages', 'go-runbook', 'package.json'),
  }).import();
  return manifest?.version;
}
