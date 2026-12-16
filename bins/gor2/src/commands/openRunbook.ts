import * as path from 'node:path';

import { loadCodeModel } from '../code/loadCodeModel.js';
import { ConfluenceClient } from '../confluence/ConfluenceClient.js';
import { storageInventory } from '../confluence/storage.js';
import { REPO_ROOT, DEFAULT_GO_RUNBOOKS_DIR, DEFAULT_GO_RUNBOOKS_REPO, RUNS_ROOT } from '../constants.js';
import { confluenceDossier, yamlDossier } from '../dossier/buildDossier.js';
import { computeDrift } from '../drift/computeDrift.js';
import { GoRunbooksCheckout, refMatches } from '../goRunbooks/GoRunbooksCheckout.js';
import { RUN_MANIFEST, RunStore } from '../run/RunStore.js';
import { resolveSource } from '../source/resolveSource.js';
import type { CodeModel } from '../types/CodeModel.js';
import type { ConfluenceSourceRef } from '../types/ConfluenceSourceRef.js';
import type { Drift } from '../types/Drift.js';
import type { PageClaimScan } from '../types/PageClaimScan.js';
import type { OpenDependencies } from '../types/OpenDependencies.js';
import type { SourceReading } from '../types/SourceReading.js';
import type { YamlSourceRef } from '../types/YamlSourceRef.js';

const SUMMARY_LIST = 5;

/**
 * Opens a runbook: recognizes the source, reads it, finds the catalog runbook, computes the drift, and writes all of it
 * into a new run. It returns only a summary; the details stay in the files of the run.
 *
 * @param input - A Confluence page URL, a go-runbooks GitHub URL, or a local YAML path
 * @param options - `local` accepts a GitHub URL whose ref differs from the checkout
 * @param deps - Environment, clock and clients
 * @returns The summary printed on stdout
 */
export async function openRunbook(
  input: string,
  options: { readonly local: boolean },
  deps: OpenDependencies,
): Promise<Record<string, unknown>> {
  const repo = deps.env['GO_RUNBOOKS_REPO'] ?? DEFAULT_GO_RUNBOOKS_REPO;
  const source = resolveSource(input, deps.env['CONFLUENCE_BASE_URL'], repo);
  const checkout = new GoRunbooksCheckout(deps.env['GO_RUNBOOKS_DIR'] ?? DEFAULT_GO_RUNBOOKS_DIR);
  const store = new RunStore(deps.runsRoot ?? RUNS_ROOT);
  const key =
    source.kind === 'confluence' ? `page-${source.pageId}` : path.basename(source.runbookPath).replace(/\.ya?ml$/i, '');
  const { runId, dir } = await store.create(key, deps.now);

  const reading =
    source.kind === 'confluence'
      ? await followClaim(
          await readConfluence(source, deps.confluence ?? ConfluenceClient.fromEnv(deps.env), checkout),
          checkout,
          repo,
          dir,
        )
      : await readYaml(source, checkout, repo, options.local, dir);
  const code = await loadCodeModel(reading.dossier.alarm.name, reading.fallbackKey);
  const drift = computeDrift(reading.dossier, code);

  for (const [name, content] of Object.entries(reading.files)) {
    if (typeof content === 'string') await RunStore.writeText(dir, name, content);
    else await RunStore.writeJson(dir, name, content);
  }
  await RunStore.writeJson(dir, 'dossier.json', reading.dossier);
  await RunStore.writeJson(dir, 'code.json', code);
  await RunStore.writeJson(dir, 'drift.json', drift);
  await RunStore.writeJson(dir, RUN_MANIFEST, {
    runId,
    createdAt: deps.now.toISOString(),
    key,
    source,
    ...(reading.yamlPath === undefined ? {} : { yamlPath: reading.yamlPath }),
  });
  return summary(runId, dir, reading, code, drift);
}

async function readConfluence(
  source: ConfluenceSourceRef,
  client: ConfluenceClient,
  checkout: GoRunbooksCheckout,
): Promise<SourceReading> {
  const page = await client.page(source.pageId);
  const storage = page.body?.storage?.value;
  if (storage === undefined) throw new Error('The page has no storage body');
  const inventory = storageInventory(storage);
  const claims = await checkout
    .scanPageClaims(source.pageId)
    .catch((): PageClaimScan => ({ complete: false, claims: [], unreadable: [] }));
  const notes: string[] = [];
  if (claims.claims.length > 1) notes.push(`page claimed by ${String(claims.claims.length)} YAML runbooks: stop`);
  else if (claims.claims.length === 1) notes.push('page managed by a go-runbooks YAML: change the YAML, not the page');
  else if (!claims.complete) notes.push('go-runbooks checkout not fully scanned: ownership unknown');
  const yamlPath = claims.claims.length === 1 ? claims.claims[0] : undefined;
  const dossier = confluenceDossier(page, inventory);
  return {
    dossier,
    // INTEROP pages are titled with the runbook key, while the alarm names end with the environment.
    fallbackKey: dossier.alarm.name,
    notes,
    files: {
      'page.storage.html': storage,
      'page.json': { id: page.id, title: page.title, version: page.version.number },
      'inventory.json': inventory,
      'claims.json': claims,
    },
    ...(yamlPath === undefined ? {} : { yamlPath }),
  };
}

/**
 * A page that one go-runbooks YAML claims moves the run to the YAML: dossier and drift come from the YAML, the page
 * stays in the run only as a reference.
 */
async function followClaim(
  page: SourceReading,
  checkout: GoRunbooksCheckout,
  repo: string,
  dir: string,
): Promise<SourceReading> {
  if (page.yamlPath === undefined) return page;
  const yaml = await readYaml(
    { kind: 'yaml', input: page.yamlPath, runbookPath: page.yamlPath },
    checkout,
    repo,
    true,
    dir,
  );
  return { ...yaml, notes: [...page.notes, ...yaml.notes], files: page.files };
}

async function readYaml(
  source: YamlSourceRef,
  checkout: GoRunbooksCheckout,
  repo: string,
  local: boolean,
  dir: string,
): Promise<SourceReading> {
  const identity = await checkout.identity();
  const notes: string[] = [];
  if (source.requestedRef !== undefined) {
    if (identity.repoSlug?.toLowerCase() !== repo.toLowerCase()) {
      throw new Error(`The local checkout is not ${repo}: set GO_RUNBOOKS_DIR`);
    }
    if (!refMatches(source.requestedRef, identity.ref)) {
      const current = identity.ref.branch ?? identity.ref.sha ?? 'unknown';
      if (!local)
        throw new Error(`The URL names ${source.requestedRef}, the checkout is on ${current}: switch, or pass --local`);
      notes.push(`reading the local checkout (${current}), not ${source.requestedRef}`);
    }
  }
  const file = await checkout.runbookFile(source.runbookPath);
  const rendered = await RunStore.readJson<unknown>(
    dir,
    path.relative(dir, await checkout.render(file, RunStore.fileIn(dir, 'render'))),
  );
  const dossier = yamlDossier(rendered, source.runbookPath);
  return {
    dossier,
    fallbackKey: path.basename(file).replace(/\.ya?ml$/i, ''),
    notes,
    files: {},
    yamlPath: source.runbookPath,
  };
}

function summary(
  runId: string,
  dir: string,
  reading: SourceReading,
  code: CodeModel,
  drift: Drift,
): Record<string, unknown> {
  const { dossier } = reading;
  return {
    ok: true,
    run: runId,
    dir: path.relative(REPO_ROOT, dir),
    source: { ...dossier.source, ...(reading.yamlPath === undefined ? {} : { yaml: reading.yamlPath }) },
    alarm: dossier.alarm.name,
    code: {
      status: code.status,
      ...(code.key === undefined ? {} : { key: code.key, dir: code.directory, knownErrors: code.knownErrors.length }),
    },
    source_cases: dossier.knownCases.length,
    drift: Object.fromEntries(
      Object.entries(drift).flatMap(([name, values]: [string, unknown]) => {
        if (!Array.isArray(values)) return [[name, values]];
        if (values.length === 0) return [];
        return [[name, values.length <= SUMMARY_LIST ? values : values.length]];
      }),
    ),
    ...(reading.notes.length === 0 ? {} : { notes: reading.notes }),
    next: 'show dossier|code|drift|headings|tables|section:<title>|node:<id>',
  };
}
