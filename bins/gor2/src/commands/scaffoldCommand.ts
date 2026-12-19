import { rm } from 'node:fs/promises';
import * as path from 'node:path';

import { GOBinaryFileExporter } from '@pagopa/go-common/exporters';
import { GOBinaryFileImporter } from '@pagopa/go-common/importers';
import * as prettier from 'prettier';

import { genericAlarmName } from '../alarms/alarmNames.js';
import { INVENTORY_DIR, REPO_ROOT } from '../constants.js';
import { RunStore } from '../run/RunStore.js';
import { FAMILY_RULES, SEND_ENVIRONMENTS, accountOfField, alarmNamesOf, renderField } from '../scaffold/familyRules.js';
import { catalogNames, listRunbookFolders } from '../scaffold/inventory.js';
import { applyManifestRegistration } from '../scaffold/manifestRegistration.js';
import { accountDataError, constPrefixOf, keyError } from '../scaffold/naming.js';
import {
  exportedConstants,
  hasProperty,
  keepSharedKnownErrors,
  propertyConstant,
  readStringProperty,
  removeConstant,
  removeProperty,
  removeUnused,
  setConstant,
  setProperty,
} from '../scaffold/tsEdit.js';
import type { Donor } from '../types/Donor.js';
import type { Dossier } from '../types/Dossier.js';
import type { FamilyRule } from '../types/FamilyRule.js';
import type { DonorHasFieldFn } from '../types/DonorHasFieldFn.js';
import type { ScaffoldRecord } from '../types/ScaffoldRecord.js';

const INTEROP_ENVIRONMENTS = ['prod', 'att', 'test'];
const CONFLUENCE_URL = /https:\/\/[\w.-]+\.atlassian\.net\/wiki\/[^'"`\s]*/g;
const PROPOSALS = 3;
const MIN_DONOR_VALUE = 4;

/**
 * `scaffold`: creates a new catalog runbook by copying a plain runbook of the same family. Without `--from` it only
 * proposes donors. It rewrites key, constants, the fields of the family and the page link, keeps only the shared known
 * errors, drops the donor tests, validates everything in memory, writes the folder and registers it in the manifest
 * of the product; if the registration fails, it removes the folder it created.
 *
 * @param dir - The run folder
 * @param values - `from`, `key`, `confluence-url`, `dry-run` and the fields of the family
 * @param env - The environment, for the Confluence base URL
 * @returns The result printed on stdout
 */
export async function scaffoldCommand(
  dir: string,
  values: Readonly<Record<string, string>>,
  env: NodeJS.ProcessEnv,
): Promise<Record<string, unknown>> {
  const folders = await listRunbookFolders();
  const from = values['from'];
  if (from === undefined) return proposeDonors(folders, await RunStore.readJson<Dossier>(dir, 'dossier.json'));
  const donor = folders.find((folder) => folder.key === from);
  if (donor === undefined) throw new Error(`No runbook folder ${from}`);
  const rule = FAMILY_RULES.find(
    (candidate) => candidate.product === donor.product && candidate.family === donor.family,
  );
  if (rule === undefined) throw new Error(`scaffold has no rules for ${donor.product} ${donor.family}`);
  if (!donor.plain) {
    const plain = folders.filter(
      (folder) => folder.family === donor.family && folder.product === donor.product && folder.plain,
    );
    throw new Error(
      `${from} has files of its own; copy a plain one: ${plain
        .slice(0, 5)
        .map((folder) => folder.key)
        .join(', ')}`,
    );
  }
  const key = values['key'] ?? '';
  const invalidKey = keyError(key);
  if (invalidKey !== undefined) throw new Error(invalidKey);
  const sources = await readDonor(donor);
  const fieldSource = sources.get(rule.fieldFile) ?? '';
  const fields = resolveFields(rule, { ...values, key }, (field) =>
    hasProperty(fieldSource, field.property, scopeIn(fieldSource, field.scope)),
  );
  const aliases = aliasesOf(rule, key, fields);
  const names = await catalogNames();
  for (const name of [key, ...aliases]) {
    const owner = names.get(name);
    if (owner !== undefined) throw new Error(`${name} is already a key or alarm name of ${owner}`);
  }
  if (folders.some((folder) => folder.key === key)) throw new Error(`A runbook folder ${key} already exists`);
  const url = values['confluence-url'] ?? (await pageUrl(dir, env));

  // A donor value the new runbook asks for too is right there: both may watch the same service.
  const requested = new Set(rule.fields.map((field) => fields[field.flag]));
  const donorValues = rule.fields
    .filter((field) => field.flag !== 'key')
    .flatMap((field) => {
      const source = sources.get(rule.fieldFile) ?? '';
      const found =
        field.kind === 'constant'
          ? constantText(source, field.property)
          : readField(source, field.property, field.scope);
      const foreign = found !== undefined && !requested.has(found);
      return foreign && found.length >= MIN_DONOR_VALUE ? [found] : [];
    });
  const rewritten = rewrite(sources, donor, rule, key, fields, url, aliases);
  const generated = new Map<string, string>();
  for (const [name, content] of rewritten.files) generated.set(name, await format(content, path.join(donor.dir, name)));
  const accountError = accountDataError(generated);
  if (accountError !== undefined) throw new Error(accountError);

  if (values['dry-run'] === 'true') {
    // A new preview replaces the previous one whole, so no file of another donor is left behind.
    await rm(RunStore.fileIn(dir, 'scaffold-preview'), { recursive: true, force: true });
    for (const [name, content] of generated) await RunStore.writeText(dir, `scaffold-preview/${name}`, content);
    return {
      ok: true,
      dryRun: true,
      preview: 'scaffold-preview/',
      aliases,
      removedKnownErrors: rewritten.removedKnownErrors,
      leftovers: leftovers(generated, donorValues),
    };
  }
  const registration = /export const (\w+): RunbookRegistration/.exec(generated.get('registration.ts') ?? '')?.[1];
  if (registration === undefined) throw new Error('registration.ts has no RunbookRegistration constant');
  const manifestFile = path.join(INVENTORY_DIR, rule.product.toLowerCase(), 'manifest.ts');
  const manifest = applyManifestRegistration(await readText(manifestFile), {
    key,
    constName: registration,
    product: rule.product,
    family: rule.family,
  });
  const target = path.join(INVENTORY_DIR, rule.product.toLowerCase(), rule.family, key);
  for (const [name, content] of generated) await writeText(path.join(target, name), content);
  try {
    await writeText(manifestFile, await format(manifest.content, manifestFile));
  } catch (error: unknown) {
    await rm(target, { recursive: true, force: true });
    throw error;
  }
  const record: ScaffoldRecord = {
    donor: donor.key,
    key,
    directory: path.relative(REPO_ROOT, target),
    files: [...generated.keys()],
    aliases,
    donorValues,
  };
  await RunStore.writeJson(dir, 'scaffold.json', record);
  return {
    ok: true,
    directory: record.directory,
    files: record.files,
    aliases,
    removedKnownErrors: rewritten.removedKnownErrors,
    leftovers: leftovers(generated, donorValues),
    next: 'write the known errors and their tests with real log rows, edit description and tags, then check',
  };
}

/**
 * The values of the fields: given, derived, checked. A field the donor lacks is not asked when it is only copied from
 * the donor, and a log group needs its SEND account.
 */
function resolveFields(
  rule: FamilyRule,
  values: Readonly<Record<string, string>>,
  donorHas: DonorHasFieldFn,
): Readonly<Record<string, string>> {
  const resolved: Record<string, string> = { ...values };
  for (const field of rule.fields) {
    if (field.onlyIfDonorHas === true && !donorHas(field)) {
      if (resolved[field.flag] !== undefined)
        throw new Error(`--${field.flag}: the runbook copied has no ${field.property}`);
      continue;
    }
    const value = resolved[field.flag] ?? field.derive?.(resolved);
    if (value === undefined) {
      if (field.required) throw new Error(`scaffold of ${rule.product} ${rule.family} needs --${field.flag}`);
      continue;
    }
    if (!field.pattern.test(value)) throw new Error(`--${field.flag}: invalid value "${value}"`);
    accountOfField(field, resolved);
    resolved[field.flag] = value;
  }
  return resolved;
}

function aliasesOf(rule: FamilyRule, key: string, fields: Readonly<Record<string, string>>): ReadonlyArray<string> {
  if (rule.product === 'SEND') return alarmNamesOf(fields['alarm-name'] ?? '{key}', key, SEND_ENVIRONMENTS);
  const environments = (fields['environments'] ?? INTEROP_ENVIRONMENTS.join(',')).split(',');
  return alarmNamesOf(fields['alarm-name'] ?? '{key}-{env}', key, environments);
}

function rewrite(
  sources: ReadonlyMap<string, string>,
  donor: Donor,
  rule: FamilyRule,
  key: string,
  fields: Readonly<Record<string, string>>,
  url: string,
  aliases: ReadonlyArray<string>,
): { readonly files: ReadonlyMap<string, string>; readonly removedKnownErrors: number } {
  const donorPrefix = /export const (\w+)_REGISTRATION\b/.exec(sources.get('registration.ts') ?? '')?.[1];
  const donorPod = readField(sources.get(rule.fieldFile) ?? '', 'podApp');
  const renames: (readonly [RegExp, string])[] = [[new RegExp(escape(donor.key), 'g'), key]];
  if (donorPrefix !== undefined) renames.push([new RegExp(`\\b${donorPrefix}(?=_[A-Z]|\\b)`, 'g'), constPrefixOf(key)]);
  if (donorPod !== undefined && fields['pod-app'] !== undefined) {
    renames.push([new RegExp(escape(podStem(donorPod)), 'g'), podStem(fields['pod-app'])]);
  }
  const out = new Map<string, string>();
  let removedKnownErrors = 0;
  for (const [name, original] of sources) {
    let content = original;
    for (const [pattern, replacement] of renames) content = content.replace(pattern, replacement);
    content = content.replace(CONFLUENCE_URL, url);
    if (name === rule.fieldFile) content = setFields(content, rule, fields);
    for (const reset of rule.resets) {
      if (reset.file === name && exportedConstants(content).includes(reset.constant)) {
        content = setConstant(content, reset.constant, '[]');
      }
    }
    if (name === 'knownErrors.ts') {
      const kept = keepSharedKnownErrors(content);
      content = kept.source;
      removedKnownErrors = kept.removed;
    }
    if (name === 'registration.ts' && rule.product === 'SEND') {
      const keyConstant = propertyConstant(content, 'key');
      const names = aliases.map((alias) => (alias === key && keyConstant !== undefined ? keyConstant : `'${alias}'`));
      content = setProperty(content, 'alarmNames', `[${names.join(', ')}]`);
    }
    if (name === 'runbook.ts' && readStringProperty(content, 'version') !== undefined) {
      content = setProperty(content, 'version', "'1.0.0'");
    }
    out.set(name, removeUnused(content));
  }
  for (const name of new Set(rule.resets.map((reset) => reset.file))) {
    if (!out.has(name)) continue;
    out.set(name, removeUnused(dropOrphanExports(out, name, rule)));
  }
  return { files: out, removedKnownErrors };
}

function dropOrphanExports(files: ReadonlyMap<string, string>, name: string, rule: FamilyRule): string {
  let content = files.get(name) ?? '';
  const kept = new Set(rule.resets.map((reset) => reset.constant));
  for (const constant of exportedConstants(content)) {
    if (kept.has(constant)) continue;
    const reference = new RegExp(`\\b${constant}\\b`);
    const usedHere = (content.match(new RegExp(reference.source, 'g'))?.length ?? 0) > 1;
    const used = usedHere || [...files].some(([other, text]) => other !== name && reference.test(text));
    if (!used) content = removeConstant(content, constant);
  }
  return content;
}

function setFields(source: string, rule: FamilyRule, fields: Readonly<Record<string, string>>): string {
  let content = source;
  for (const property of rule.alwaysRemove) content = removeProperty(content, property);
  for (const field of rule.fields) {
    const value = fields[field.flag];
    if (value === undefined) {
      if (rule.removeUnlessGiven.includes(field.property)) content = removeProperty(content, field.property);
      continue;
    }
    const text = renderField(field, value, fields);
    if (field.kind === 'constant') {
      content = setConstant(content, field.property, text);
      continue;
    }
    const scope = scopeIn(content, field.scope);
    const named = propertyConstant(content, field.property, scope);
    content =
      named === undefined ? setProperty(content, field.property, text, scope) : setConstant(content, named, text);
  }
  return content;
}

function proposeDonors(folders: ReadonlyArray<Donor>, dossier: Dossier): Record<string, unknown> {
  const words = new Set(
    [...dossier.resources.logGroups, ...dossier.resources.lambdas, ...dossier.resources.services, dossier.alarm.name]
      .flatMap((name) => genericAlarmName(name).split(/[^a-z0-9]+/))
      .filter((word) => word.length > 2),
  );
  const ranked = folders
    .filter(
      (folder) =>
        folder.plain && FAMILY_RULES.some((rule) => rule.product === folder.product && rule.family === folder.family),
    )
    .map((folder) => ({
      folder,
      score: folder.key
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((word) => words.has(word)).length,
    }))
    .sort((a, b) => b.score - a.score || a.folder.key.localeCompare(b.folder.key))
    .slice(0, PROPOSALS);
  return {
    ok: true,
    proposals: ranked.map(({ folder }) => {
      const rule = FAMILY_RULES.find(
        (candidate) => candidate.product === folder.product && candidate.family === folder.family,
      );
      return {
        from: folder.key,
        family: `${folder.product} ${folder.family}`,
        needs: [
          ...new Set(
            (rule?.fields ?? []).flatMap((field) => [
              ...(field.required && field.derive === undefined && field.onlyIfDonorHas !== true
                ? [`--${field.flag}`]
                : []),
              ...(field.accountFlag === undefined ? [] : [`--${field.accountFlag}`]),
            ]),
          ),
        ],
      };
    }),
    next: 'scaffold --from <key> --key <new key> with the fields of its family',
  };
}

function leftovers(
  files: ReadonlyMap<string, string>,
  donorValues: ReadonlyArray<string>,
): Record<string, ReadonlyArray<string>> {
  const found: Record<string, string[]> = {};
  for (const value of donorValues) {
    const where = [...files].filter(([, content]) => content.includes(value)).map(([name]) => name);
    if (where.length > 0) found[value] = where;
  }
  return found;
}

async function readDonor(donor: Donor): Promise<Map<string, string>> {
  const sources = new Map<string, string>();
  for (const file of donor.files) sources.set(file, await readText(path.join(donor.dir, file)));
  return sources;
}

async function pageUrl(dir: string, env: NodeJS.ProcessEnv): Promise<string> {
  const manifest = await RunStore.manifest(dir);
  const base = env['CONFLUENCE_BASE_URL']?.replace(/\/+$/, '').replace(/\/wiki$/, '');
  if (manifest.source.kind !== 'confluence' || base === undefined || base === '') {
    throw new Error('Pass --confluence-url with the page of the new runbook');
  }
  return `${base}/wiki/pages/viewpage.action?pageId=${manifest.source.pageId}`;
}

function readField(source: string, property: string, scope?: ReadonlyArray<string>): string | undefined {
  return readStringProperty(source, property, scopeIn(source, scope));
}

function scopeIn(source: string, scope: ReadonlyArray<string> | undefined): string | undefined {
  return scope?.find((candidate) => new RegExp(`\\bconst ${candidate}\\b`).test(source));
}

function constantText(source: string, name: string): string | undefined {
  return new RegExp(`\\bconst ${name}\\s*=\\s*'([^']+)'`).exec(source)?.[1];
}

function podStem(podApp: string): string {
  return podApp.replace(/^interop-(?:be-)?/, '');
}

function escape(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

async function format(content: string, filepath: string): Promise<string> {
  const config = await prettier.resolveConfig(filepath);
  return prettier.format(content, { ...config, filepath });
}

async function readText(file: string): Promise<string> {
  return (await new GOBinaryFileImporter({ inputPath: file }).import())?.toString('utf8') ?? '';
}

async function writeText(file: string, content: string): Promise<void> {
  await new GOBinaryFileExporter({ outputPath: file }).export(Buffer.from(content, 'utf8'));
}
