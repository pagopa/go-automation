import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

const currentDir = path.dirname(fileURLToPath(import.meta.url));

/** Absolute path to the monorepo root (bins/gor2/src → repo root). */
export const REPO_ROOT = path.resolve(currentDir, '..', '..', '..');

/** Root of the go-runbook inventory: `inventory/<product>/<family>/<key>/`. */
export const INVENTORY_DIR = path.join(REPO_ROOT, 'packages', 'go-runbook', 'src', 'inventory');

/** Where every run keeps its files; `data/*` is ignored by git. */
export const RUNS_ROOT = path.join(REPO_ROOT, 'data', 'gor2', 'runs');

/** Upper bound of the serialized line a command prints on stdout. */
export const MAX_STDOUT_BYTES = 4096;

/** Default local checkout of go-runbooks, next to this repository. */
export const DEFAULT_GO_RUNBOOKS_DIR = path.resolve(REPO_ROOT, '..', 'go-runbooks');

/** The GitHub repository a go-runbooks URL must point to, unless `GO_RUNBOOKS_REPO` says otherwise. */
export const DEFAULT_GO_RUNBOOKS_REPO = 'pagopa/go-runbooks';
