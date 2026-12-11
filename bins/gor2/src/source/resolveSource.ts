import * as path from 'node:path';

import type { SourceRef } from '../types/SourceRef.js';

const RUNBOOKS_MARKER = 'data/runbooks/';
const CONFLUENCE_PAGE_PATH = /\/pages\/(\d+)(?:\/|$)/;
const DIGITS = /^\d+$/;

/**
 * Recognizes what `open` was given: a Confluence page of the configured site, a GitHub URL of the expected go-runbooks
 * repository (`blob` or `raw`), or a local YAML path. A Confluence URL of another origin, or a GitHub URL of another
 * repository, is refused rather than guessed.
 *
 * @param input - The argument of `open`
 * @param confluenceBase - `CONFLUENCE_BASE_URL`, when set
 * @param expectedRepo - `owner/repo` of go-runbooks
 * @returns The recognized source
 * @throws Error when the input matches none of the accepted forms
 */
export function resolveSource(input: string, confluenceBase: string | undefined, expectedRepo: string): SourceRef {
  if (!/^https?:\/\//i.test(input)) {
    return { kind: 'yaml', input, runbookPath: runbookPathOf(input.split(path.sep).join('/')) };
  }
  const url = new URL(input);
  if (url.hostname === 'github.com' || url.hostname === 'raw.githubusercontent.com') {
    return githubSource(input, url, expectedRepo);
  }
  return confluenceSource(input, url, confluenceBase);
}

function confluenceSource(input: string, url: URL, confluenceBase: string | undefined): SourceRef {
  if (confluenceBase === undefined || confluenceBase === '') {
    throw new Error('CONFLUENCE_BASE_URL is not set: a Confluence URL cannot be checked');
  }
  const base = new URL(confluenceBase);
  if (url.protocol !== 'https:' || url.origin !== base.origin) {
    throw new Error('The page URL does not belong to the configured Confluence site');
  }
  const pageId = CONFLUENCE_PAGE_PATH.exec(url.pathname)?.[1] ?? url.searchParams.get('pageId') ?? '';
  if (!DIGITS.test(pageId)) throw new Error('Cannot read a Confluence page id from the URL');
  return { kind: 'confluence', url: input, pageId };
}

function githubSource(input: string, url: URL, expectedRepo: string): SourceRef {
  if (url.protocol !== 'https:') throw new Error('A GitHub URL must use HTTPS');
  const segments = url.pathname.split('/').filter((segment) => segment !== '');
  const [owner, repo] = segments;
  if (owner === undefined || repo === undefined || `${owner}/${repo}`.toLowerCase() !== expectedRepo.toLowerCase()) {
    throw new Error(`The URL does not point to ${expectedRepo}`);
  }
  // blob URLs carry `/blob/<ref>/…`, raw URLs `/<ref>/…`; a ref may contain slashes, so it ends at data/runbooks/.
  const rest = url.hostname === 'github.com' ? afterBlob(segments.slice(2)) : segments.slice(2);
  const joined = rest.join('/');
  const marker = joined.indexOf(RUNBOOKS_MARKER);
  if (marker <= 0) throw new Error(`The URL does not name a file below ${RUNBOOKS_MARKER}`);
  const requestedRef = joined.slice(0, marker - 1);
  return { kind: 'yaml', input, runbookPath: runbookPathOf(joined.slice(marker)), requestedRef };
}

function afterBlob(segments: ReadonlyArray<string>): ReadonlyArray<string> {
  if (segments[0] !== 'blob') throw new Error('A github.com URL must be a blob URL of a file');
  return segments.slice(1);
}

function runbookPathOf(value: string): string {
  const marker = value.lastIndexOf(RUNBOOKS_MARKER);
  const relative = marker >= 0 ? value.slice(marker + RUNBOOKS_MARKER.length) : value;
  if (!/\.ya?ml$/i.test(relative)) throw new Error('A go-runbooks runbook is a .yaml file');
  if (relative.split('/').includes('..')) throw new Error('The runbook path must not leave data/runbooks/');
  return relative;
}
