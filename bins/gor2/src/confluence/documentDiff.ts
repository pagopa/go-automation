import { createHash } from 'node:crypto';

import type { BlockLine } from '../types/BlockLine.js';
import type { StorageNode } from '../types/StorageNode.js';
import { references } from './structure.js';
import { innerHtml, parseStorage, storageText } from './storage.js';

const BLOCKS = new Set(['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'pre', 'ac:plain-text-body']);
const CONTAINERS = new Set(['td', 'th', 'li']);
const HEADING = /^h[1-6]$/;
const CONTEXT = 1;

/**
 * The text lines of a page, one per block (paragraph, heading, cell or item without paragraphs, code body).
 *
 * @param html - The storage document
 * @returns The lines with their section
 */
function blockLines(html: string): ReadonlyArray<BlockLine> {
  const lines: BlockLine[] = [];
  let section = '';
  for (const node of parseStorage(html).nodes) {
    if (!isBlock(node)) continue;
    const text = storageText(innerHtml(html, node));
    if (HEADING.test(node.tag)) section = text;
    if (text !== '') lines.push({ section, text });
  }
  return lines;
}

/**
 * The full review document of an edit: changed lines with one line of context under their section, then the
 * references, macros and images the edit removed or added, even those without text.
 *
 * @param before - The page as read
 * @param after - The page to publish
 * @returns The document and its counts
 */
export function documentDiff(
  before: string,
  after: string,
): { readonly text: string; readonly removed: number; readonly added: number } {
  const a = blockLines(before);
  const b = blockLines(after);
  const ops = lineDiff(
    a.map((line) => line.text),
    b.map((line) => line.text),
  );
  const out: string[] = [];
  let removed = 0;
  let added = 0;
  let lastSection: string | undefined;
  let lastPrinted = -1;
  for (const [index, op] of ops.entries()) {
    const near = ops.slice(Math.max(0, index - CONTEXT), index + CONTEXT + 1).some((other) => other.kind !== 'same');
    if (op.kind === 'same' && !near) continue;
    const section = op.kind === 'add' ? b[op.b]?.section : a[op.a]?.section;
    if (lastPrinted !== index - 1 || section !== lastSection) {
      out.push(`@@ ${section === '' || section === undefined ? '(top)' : section}`);
      lastSection = section;
    }
    lastPrinted = index;
    if (op.kind === 'same') out.push(`  ${a[op.a]?.text ?? ''}`);
    if (op.kind === 'remove') {
      removed += 1;
      out.push(`- ${a[op.a]?.text ?? ''}`);
    }
    if (op.kind === 'add') {
      added += 1;
      out.push(`+ ${b[op.b]?.text ?? ''}`);
    }
  }
  out.push(...listDiff('references', references(before), references(after)));
  out.push(...listDiff('macros', tagged(before, 'ac:structured-macro'), tagged(after, 'ac:structured-macro')));
  out.push(...listDiff('images', tagged(before, 'ac:image'), tagged(after, 'ac:image')));
  return { text: out.join('\n'), removed, added };
}

/**
 * The hash the committente confirms: it binds page, base version, base content, authenticated account and body.
 *
 * @param parts - Page id, base version, base hash, account id, body hash
 * @returns The hash, hex encoded
 */
export function confirmationHash(parts: {
  readonly pageId: string;
  readonly baseVersion: number;
  readonly baseSha256: string;
  readonly accountId: string;
  readonly bodySha256: string;
}): string {
  return createHash('sha256')
    .update(JSON.stringify([parts.pageId, parts.baseVersion, parts.baseSha256, parts.accountId, parts.bodySha256]))
    .digest('hex');
}

function isBlock(node: StorageNode): boolean {
  if (BLOCKS.has(node.tag)) return !hasAncestor(node, 'ac:parameter');
  return (
    CONTAINERS.has(node.tag) &&
    !node.children.some((child) => BLOCKS.has(child.tag) || child.tag === 'ul' || child.tag === 'ol')
  );
}

function hasAncestor(node: StorageNode, tag: string): boolean {
  for (let parent = node.parent; parent !== undefined; parent = parent.parent) if (parent.tag === tag) return true;
  return false;
}

function tagged(html: string, tag: string): ReadonlyArray<string> {
  return parseStorage(html)
    .nodes.filter((node) => node.tag === tag)
    .map((node) => `${node.attrs['ac:name'] ?? tag} ${storageText(innerHtml(html, node)).slice(0, 60)}`.trim());
}

function listDiff(label: string, before: ReadonlyArray<string>, after: ReadonlyArray<string>): ReadonlyArray<string> {
  const count = (list: ReadonlyArray<string>): Map<string, number> => {
    const counts = new Map<string, number>();
    for (const item of list) counts.set(item, (counts.get(item) ?? 0) + 1);
    return counts;
  };
  const a = count(before);
  const b = count(after);
  const lines: string[] = [];
  for (const [item, n] of a) if ((b.get(item) ?? 0) < n) lines.push(`- ${item}`);
  for (const [item, n] of b) if ((a.get(item) ?? 0) < n) lines.push(`+ ${item}`);
  return lines.length === 0 ? [] : [`@@ ${label}`, ...lines];
}

type LineOp =
  | { readonly kind: 'same'; readonly a: number; readonly b: number }
  | { readonly kind: 'remove'; readonly a: number }
  | { readonly kind: 'add'; readonly b: number };

function lineDiff(a: ReadonlyArray<string>, b: ReadonlyArray<string>): ReadonlyArray<LineOp> {
  const width = b.length + 1;
  const lcs = new Uint32Array((a.length + 1) * width);
  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) {
      lcs[i * width + j] =
        a[i] === b[j]
          ? (lcs[(i + 1) * width + j + 1] ?? 0) + 1
          : Math.max(lcs[(i + 1) * width + j] ?? 0, lcs[i * width + j + 1] ?? 0);
    }
  }
  const ops: LineOp[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      ops.push({ kind: 'same', a: i, b: j });
      i += 1;
      j += 1;
    } else if (i < a.length && (j === b.length || (lcs[(i + 1) * width + j] ?? 0) >= (lcs[i * width + j + 1] ?? 0))) {
      ops.push({ kind: 'remove', a: i });
      i += 1;
    } else {
      ops.push({ kind: 'add', b: j });
      j += 1;
    }
  }
  return ops;
}
