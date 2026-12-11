import { execFile } from 'node:child_process';
import { realpath } from 'node:fs/promises';
import * as path from 'node:path';
import { promisify } from 'node:util';

import { listFiles } from '@pagopa/go-common/files';
import { GOBinaryFileExporter } from '@pagopa/go-common/exporters';
import { GOBinaryFileImporter } from '@pagopa/go-common/importers';
import { parse } from 'yaml';

import type { CheckoutIdentity } from '../types/CheckoutIdentity.js';
import type { CheckoutRef } from '../types/CheckoutRef.js';
import type { PageClaimScan } from '../types/PageClaimScan.js';
import { errorOutput } from '../output/errorOutput.js';

const exec = promisify(execFile);
const RUNBOOKS_DIR = path.join('data', 'runbooks');
const GITHUB_REMOTE = /github\.com[:/]([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/i;
const SHA = /^[0-9a-f]{7,40}$/i;
const RENDER_TIMEOUT_MS = 120_000;
const DEFAULTS_FILE = path.join('data', 'configs', 'defaults.yaml');

/**
 * A local checkout of go-runbooks. Its git metadata is read as files (HEAD, the `.git` pointer of a linked worktree,
 * the shared config), never through a git command; render and validation are delegated to its own npm scripts.
 */
export class GoRunbooksCheckout {
  constructor(private readonly dir: string) {}

  /**
   * Reads which repository and ref the checkout is on.
   *
   * @returns The identity, without repository when `origin` is not a GitHub remote
   * @throws Error when the folder is not a git checkout
   */
  async identity(): Promise<CheckoutIdentity> {
    const { gitDir, commonDir } = await this.gitDirs();
    const head = await readText(path.join(gitDir, 'HEAD'));
    if (head === undefined) throw new Error(`${this.dir} is not a git checkout`);
    const config = (await readText(path.join(commonDir, 'config'))) ?? '';
    const repoSlug = originSlug(config);
    return { dir: this.dir, ...(repoSlug === undefined ? {} : { repoSlug }), ref: refOf(head.trim()) };
  }

  /**
   * Resolves a runbook path below `data/runbooks/` to its real file, refusing anything that leaves that folder.
   *
   * @param runbookPath - Path below `data/runbooks/`
   * @returns The real absolute path
   */
  async runbookFile(runbookPath: string): Promise<string> {
    const root = await realpath(path.join(this.dir, RUNBOOKS_DIR));
    const file = await realpath(path.join(root, runbookPath));
    if (!file.startsWith(root + path.sep)) throw new Error('The runbook path leaves data/runbooks/');
    return file;
  }

  /**
   * Finds the YAML runbooks that declare a Confluence page, with the key the sync writer reads.
   *
   * @param pageId - The Confluence page id
   * @returns The claims, and whether every file could be read
   */
  async scanPageClaims(pageId: string): Promise<PageClaimScan> {
    const root = path.join(this.dir, RUNBOOKS_DIR);
    const files = await listFiles(root, { extension: '.yaml', recursive: true, optional: true });
    const claims: string[] = [];
    const unreadable: string[] = [];
    for (const file of files) {
      const relative = file.split(path.sep).join('/');
      if (path.basename(file) === 'defaults.yaml') continue;
      try {
        const document: unknown = parse((await readText(path.join(root, file))) ?? '');
        if (pageIdOf(document) === pageId) claims.push(relative);
      } catch {
        unreadable.push(relative);
      }
    }
    return { complete: files.length > 0 && unreadable.length === 0, claims, unreadable };
  }

  /**
   * Renders one runbook to JSON with go-runbooks' own renderer, writing into the given folder. The renderer runs with
   * a minimal environment: no Confluence, Watchtower or AWS credentials.
   *
   * @param runbookFile - Real path of the YAML
   * @param outDir - Folder of the run that receives the JSON
   * @returns Path of the rendered JSON
   */
  async render(runbookFile: string, outDir: string): Promise<string> {
    await exec('npm', ['run', '-s', 'render', '--', runbookFile, '-f', 'json', '-o', outDir], {
      cwd: this.dir,
      env: minimalEnv(),
      timeout: RENDER_TIMEOUT_MS,
      maxBuffer: 4 * 1024 * 1024,
    });
    const root = await realpath(path.join(this.dir, RUNBOOKS_DIR));
    return path.join(outDir, path.relative(root, runbookFile).replace(/\.ya?ml$/i, '.json'));
  }

  /**
   * Validates runbooks with go-runbooks' own `validate`, in a minimal environment, checking the known errors against
   * the catalog module given instead of the go-runbook installed in the checkout.
   *
   * @param runbookFile - Real path of the YAML; `undefined` validates every runbook of the checkout
   * @param catalogModule - The module exporting the `RUNBOOK_CATALOG` to check the known errors against
   * @returns Whether it passed, and the error lines
   */
  async validate(
    runbookFile: string | undefined,
    catalogModule: string,
  ): Promise<{ readonly ok: boolean; readonly errors: ReadonlyArray<string> }> {
    const files = runbookFile === undefined ? [] : [runbookFile];
    try {
      await exec('npm', ['run', '-s', 'validate', '--', ...files, '--catalog', catalogModule], {
        cwd: this.dir,
        env: minimalEnv(),
        timeout: RENDER_TIMEOUT_MS,
        maxBuffer: 4 * 1024 * 1024,
      });
      return { ok: true, errors: [] };
    } catch (error: unknown) {
      const output = errorOutput(error, 'stdout');
      const errors = output
        .split('\n')
        .filter((line) => line.includes('ERROR'))
        .map((line) => line.trim());
      return { ok: false, errors: errors.length > 0 ? errors : [errorOutput(error, 'stderr').slice(-600)] };
    }
  }

  /**
   * The version of go-runbook installed in the checkout, which its `validate` checks the parity against.
   *
   * @returns The version, or `undefined` when it is not installed
   */
  async installedGoRunbookVersion(): Promise<string | undefined> {
    const text = await readText(path.join(this.dir, 'node_modules', '@pagopa', 'go-runbook', 'package.json'));
    if (text === undefined) return undefined;
    const version: unknown = (JSON.parse(text) as Record<string, unknown>)['version'];
    return typeof version === 'string' ? version : undefined;
  }

  /**
   * The user alias `mention()` takes for a Confluence account, from `data/configs/defaults.yaml`.
   *
   * @param accountId - The Confluence account id
   * @returns The alias, or `undefined` when the account is not listed
   */
  async userAlias(accountId: string): Promise<string | undefined> {
    const document: unknown = parse((await readText(path.join(this.dir, DEFAULTS_FILE))) ?? '');
    const users = recordAt(document, ['variables', 'users']);
    for (const [alias, user] of Object.entries(users ?? {})) {
      if (recordAt(user, [])?.['account_id'] === accountId) return alias;
    }
    return undefined;
  }

  /**
   * Reads a runbook YAML of the checkout.
   *
   * @param runbookPath - Path below `data/runbooks/`
   * @returns The real path and the text
   */
  async readRunbook(runbookPath: string): Promise<{ readonly file: string; readonly text: string }> {
    const file = await this.runbookFile(runbookPath);
    return { file, text: (await readText(file)) ?? '' };
  }

  /**
   * Rewrites a runbook YAML of the checkout.
   *
   * @param runbookPath - Path below `data/runbooks/`
   * @param text - The new text
   */
  async writeRunbook(runbookPath: string, text: string): Promise<void> {
    const file = await this.runbookFile(runbookPath);
    await new GOBinaryFileExporter({ outputPath: file }).export(Buffer.from(text, 'utf8'));
  }

  private async gitDirs(): Promise<{ readonly gitDir: string; readonly commonDir: string }> {
    const dotGit = path.join(this.dir, '.git');
    const pointer = await readText(dotGit).catch(() => undefined);
    if (pointer === undefined) return { gitDir: dotGit, commonDir: dotGit };
    const target = /^gitdir:\s*(.+)$/m.exec(pointer)?.[1]?.trim();
    if (target === undefined) throw new Error(`${this.dir} is not a git checkout`);
    const gitDir = path.resolve(this.dir, target);
    const common = (await readText(path.join(gitDir, 'commondir')))?.trim();
    return { gitDir, commonDir: common === undefined ? gitDir : path.resolve(gitDir, common) };
  }
}

/**
 * Whether the ref a URL names is the one the checkout is on. A commit can be verified only against a detached HEAD.
 *
 * @param requested - Ref from the URL
 * @param ref - Ref of the checkout
 * @returns True when they match
 */
export function refMatches(requested: string, ref: CheckoutRef): boolean {
  if (ref.branch !== undefined) return requested === ref.branch;
  return ref.sha !== undefined && SHA.test(requested) && ref.sha.toLowerCase().startsWith(requested.toLowerCase());
}

async function readText(file: string): Promise<string | undefined> {
  const content = await new GOBinaryFileImporter({ inputPath: file, optional: true }).import();
  return content?.toString('utf8');
}

function refOf(head: string): CheckoutRef {
  const branch = /^ref:\s*refs\/heads\/(.+)$/.exec(head)?.[1];
  if (branch !== undefined) return { branch };
  return SHA.test(head) ? { sha: head } : {};
}

function originSlug(config: string): string | undefined {
  const section = /\[remote "origin"\]([\s\S]*?)(?:\n\[|$)/.exec(config)?.[1] ?? '';
  const url = /^\s*url\s*=\s*(\S+)/m.exec(section)?.[1];
  const match = url === undefined ? null : GITHUB_REMOTE.exec(url);
  return match === null ? undefined : `${match[1]}/${match[2]}`;
}

function pageIdOf(document: unknown): string | undefined {
  if (typeof document !== 'object' || document === null) return undefined;
  const metadata: unknown = (document as Record<string, unknown>)['metadata'];
  if (typeof metadata !== 'object' || metadata === null) return undefined;
  const confluence: unknown = (metadata as Record<string, unknown>)['confluence'];
  if (typeof confluence !== 'object' || confluence === null) return undefined;
  const id: unknown = (confluence as Record<string, unknown>)['page_id'];
  return typeof id === 'string' || typeof id === 'number' ? String(id) : undefined;
}

function recordAt(value: unknown, keys: ReadonlyArray<string>): Record<string, unknown> | undefined {
  let current = value;
  for (const key of keys) {
    if (typeof current !== 'object' || current === null) return undefined;
    current = (current as Record<string, unknown>)[key];
  }
  return typeof current === 'object' && current !== null ? (current as Record<string, unknown>) : undefined;
}

function minimalEnv(): NodeJS.ProcessEnv {
  const keep = ['PATH', 'HOME', 'TMPDIR', 'LANG', 'NODE_OPTIONS'];
  return Object.fromEntries(
    keep.flatMap((name) => (process.env[name] === undefined ? [] : [[name, process.env[name]]])),
  );
}
