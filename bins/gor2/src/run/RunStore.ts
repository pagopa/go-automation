import { access, chmod, mkdir, realpath } from 'node:fs/promises';
import * as path from 'node:path';

import { listFiles } from '@pagopa/go-common/files';
import { GOBinaryFileExporter } from '@pagopa/go-common/exporters';
import { GOBinaryFileImporter, GOJSONFileImporter } from '@pagopa/go-common/importers';

import type { RunManifest } from '../types/RunManifest.js';

const SAFE_KEY = /[^\w.-]+/g;
const MANIFEST = 'run.json';

/**
 * The folders of the runs: `<root>/<key>/<timestamp>/`, readable by the owner only. Every path a command reads or
 * writes is resolved inside the run, so a selector can never reach another file.
 */
export class RunStore {
  constructor(private readonly root: string) {}

  /**
   * Creates the folder of a new run.
   *
   * @param key - What the run is about (alarm or page)
   * @param now - Creation time
   * @returns Run id (`<key>/<timestamp>`) and its folder
   */
  async create(key: string, now: Date): Promise<{ readonly runId: string; readonly dir: string }> {
    const safeKey = key.replace(SAFE_KEY, '_').slice(0, 120) || 'runbook';
    const runId = `${safeKey}/${now.toISOString().replace(/[:.]/g, '-')}`;
    const dir = path.join(this.root, runId);
    await mkdir(dir, { recursive: true, mode: 0o700 });
    await chmod(dir, 0o700);
    return { runId, dir };
  }

  /**
   * The folder of an existing run; without an id, the most recent run.
   *
   * @param runId - `<key>/<timestamp>`, as `open` printed it
   * @returns Its real folder
   * @throws Error when the run does not exist or the id leaves the runs folder
   */
  async resolve(runId?: string): Promise<string> {
    const id = runId ?? (await this.latest());
    const root = await realpath(this.root);
    const dir = await realpath(path.join(root, id)).catch(() => {
      throw new Error(`Unknown run ${id}`);
    });
    if (!dir.startsWith(root + path.sep)) throw new Error('The run id leaves the runs folder');
    return dir;
  }

  /**
   * Resolves a file of a run, refusing anything outside it.
   *
   * @param dir - The run folder
   * @param relative - Path inside the run
   * @returns The absolute path
   */
  static fileIn(dir: string, relative: string): string {
    const file = path.resolve(dir, relative);
    if (!file.startsWith(dir + path.sep)) throw new Error('The path leaves the run folder');
    return file;
  }

  /**
   * Writes a JSON file of the run.
   *
   * @param dir - The run folder
   * @param relative - Path inside the run
   * @param value - The value
   */
  static async writeJson(dir: string, relative: string, value: unknown): Promise<void> {
    await RunStore.writeText(dir, relative, `${JSON.stringify(value, null, 2)}\n`);
  }

  /**
   * Writes a text file of the run.
   *
   * @param dir - The run folder
   * @param relative - Path inside the run
   * @param text - The content
   */
  static async writeText(dir: string, relative: string, text: string): Promise<void> {
    const file = RunStore.fileIn(dir, relative);
    await new GOBinaryFileExporter({ outputPath: file }).export(Buffer.from(text, 'utf8'));
    await chmod(file, 0o600);
  }

  /**
   * Reads a JSON file of the run.
   *
   * @param dir - The run folder
   * @param relative - Path inside the run
   * @returns The value
   */
  static async readJson<T>(dir: string, relative: string): Promise<T> {
    const value = await new GOJSONFileImporter<T>({ inputPath: RunStore.fileIn(dir, relative) }).import();
    if (value === undefined) throw new Error(`Missing ${relative}`);
    return value;
  }

  /**
   * Reads a text file of the run, after checking that its real path stays inside the run.
   *
   * @param dir - The run folder
   * @param relative - Path inside the run
   * @returns The content
   */
  static async readText(dir: string, relative: string): Promise<string> {
    const file = await realpath(RunStore.fileIn(dir, relative));
    if (!file.startsWith(dir + path.sep)) throw new Error('The path leaves the run folder');
    return (await new GOBinaryFileImporter({ inputPath: file }).import())?.toString('utf8') ?? '';
  }

  /**
   * Whether a file of the run exists.
   *
   * @param dir - The run folder
   * @param relative - Path inside the run
   * @returns True when it exists
   */
  static async has(dir: string, relative: string): Promise<boolean> {
    try {
      await access(RunStore.fileIn(dir, relative));
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Reads the manifest of a run.
   *
   * @param dir - The run folder
   * @returns The manifest
   */
  static async manifest(dir: string): Promise<RunManifest> {
    return RunStore.readJson<RunManifest>(dir, MANIFEST);
  }

  private async latest(): Promise<string> {
    const manifests = await listFiles(this.root, { extension: '.json', recursive: true, optional: true });
    const runs = manifests
      .filter((file) => path.basename(file) === MANIFEST)
      .map((file) => path.dirname(file))
      .sort((a, b) => (path.basename(a) < path.basename(b) ? -1 : 1));
    const last = runs[runs.length - 1];
    if (last === undefined) throw new Error('No run yet: start with open');
    return last;
  }
}

/** Name of the manifest file of a run. */
export const RUN_MANIFEST = MANIFEST;
