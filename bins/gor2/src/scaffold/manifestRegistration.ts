import type { ManifestRegistration } from '../types/ManifestRegistration.js';

const MANIFEST_IMPORT = /^import \{ (\w+) \} from '\.\/([a-z0-9]+)\/([^']+)\/registration\.js';$/gm;
const FAMILY_LABELS: Readonly<Record<string, string>> = {
  apigw: 'API Gateway',
  lambda: 'Lambda',
  downstream: 'downstream',
  service: 'log applicativi',
  k8s: 'Kubernetes',
};

/**
 * Adds the import and the array entry of a registration to the manifest of its product, inside the block of its
 * family; idempotent, and it completes a half-wired manifest.
 *
 * @param source - The manifest source
 * @param registration - Key, registration constant, product and family
 * @returns The new source and whether it changed
 * @throws Error when another runbook already exports the same constant, or the manifest has an unexpected shape
 */
export function applyManifestRegistration(
  source: string,
  registration: ManifestRegistration,
): { readonly content: string; readonly changed: boolean } {
  const importedFrom = importedFromRunbook(source, registration.constName);
  const ownPath = `${registration.family}/${registration.key}`;
  if (importedFrom !== undefined && importedFrom !== ownPath) {
    throw new Error(`The manifest already imports ${registration.constName} from ${importedFrom}`);
  }
  const needsImport = importedFrom === undefined;
  const needsEntry = !hasEntry(source, registration);
  if (!needsImport && !needsEntry) return { content: source, changed: false };
  let content = source;
  if (needsImport) content = insertImport(content, registration);
  if (needsEntry) content = insertEntry(content, registration);
  return { content, changed: true };
}

function anchor(product: string): string {
  return `export const ${product}_MANIFEST: ReadonlyArray<RunbookRegistration> = [`;
}

function label(family: string): string {
  return FAMILY_LABELS[family] ?? family;
}

function insertImport(source: string, registration: ManifestRegistration): string {
  let lastImportEnd = -1;
  let lastFamilyImportEnd = -1;
  for (const match of source.matchAll(MANIFEST_IMPORT)) {
    lastImportEnd = match.index + match[0].length;
    if (match[2] === registration.family) lastFamilyImportEnd = lastImportEnd;
  }
  if (lastImportEnd === -1) throw new Error('The manifest has no registration imports');
  const line = `import { ${registration.constName} } from './${registration.family}/${registration.key}/registration.js';`;
  if (lastFamilyImportEnd !== -1) {
    return `${source.slice(0, lastFamilyImportEnd)}\n${line}${source.slice(lastFamilyImportEnd)}`;
  }
  return `${source.slice(0, lastImportEnd)}\n// ${label(registration.family)}\n${line}${source.slice(lastImportEnd)}`;
}

function arrayEnd(source: string, product: string): number {
  const start = source.indexOf(anchor(product));
  if (start === -1) throw new Error(`The manifest has no ${product}_MANIFEST`);
  const close = source.indexOf('];', start);
  if (close === -1) throw new Error(`${product}_MANIFEST is not closed`);
  return close;
}

function insertEntry(source: string, registration: ManifestRegistration): string {
  const close = arrayEnd(source, registration.product);
  const start = source.indexOf(anchor(registration.product));
  const comment = `  // ${label(registration.family)}\n`;
  const block = source.indexOf(comment, start);
  const entry = `  ${registration.constName},\n`;
  if (block === -1 || block > close) return `${source.slice(0, close)}${comment}${entry}${source.slice(close)}`;
  const next = source.indexOf('  // ', block + comment.length);
  const at = next !== -1 && next < close ? next : close;
  return `${source.slice(0, at)}${entry}${source.slice(at)}`;
}

function importedFromRunbook(source: string, constName: string): string | undefined {
  for (const match of source.matchAll(MANIFEST_IMPORT)) {
    if (match[1] === constName && match[2] !== undefined && match[3] !== undefined) return `${match[2]}/${match[3]}`;
  }
  return undefined;
}

function hasEntry(source: string, registration: ManifestRegistration): boolean {
  const start = source.indexOf(anchor(registration.product)) + anchor(registration.product).length;
  const body = source.slice(start, arrayEnd(source, registration.product));
  return body.split('\n').some((line) => line.trim().replace(/\s*\/\/.*$/, '') === `${registration.constName},`);
}
