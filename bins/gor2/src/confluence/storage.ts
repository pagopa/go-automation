import { createHash } from 'node:crypto';

import type { EditableNode } from '../types/EditableNode.js';
import type { MarkupToken } from '../types/MarkupToken.js';
import type { StorageInventory } from '../types/StorageInventory.js';
import type { StorageNode } from '../types/StorageNode.js';
import type { StorageTable } from '../types/StorageTable.js';

const VOID_TAGS = new Set(['br', 'hr', 'img', 'col', 'input', 'meta', 'link', 'wbr']);
const EDITABLE_TAGS = new Set(['p', 'h1', 'h2', 'h3', 'h4', 'li', 'td', 'th', 'ac:structured-macro']);
const HEADING = /^h[1-6]$/;
const ATTRIBUTES = /([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
const ENTITIES: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  rsquo: '’',
  lsquo: '‘',
  ldquo: '“',
  rdquo: '”',
  laquo: '«',
  raquo: '»',
  agrave: 'à',
  egrave: 'è',
  eacute: 'é',
  igrave: 'ì',
  ograve: 'ò',
  ugrave: 'ù',
  Agrave: 'À',
  Egrave: 'È',
  Eacute: 'É',
  rarr: '→',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  bull: '•',
};

/**
 * SHA-256 of a text, hex encoded.
 *
 * @param value - The text
 * @returns The digest
 */
export function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

/**
 * Decodes one entity of the storage format: numeric, hexadecimal or named.
 *
 * @param entity - The whole entity, kept when its name is unknown
 * @param name - The name between `&` and `;`
 * @returns The character
 */
export function decodeEntity(entity: string, name: string): string {
  if (name.startsWith('#x') || name.startsWith('#X')) return String.fromCodePoint(parseInt(name.slice(2), 16));
  if (name.startsWith('#')) return String.fromCodePoint(Number(name.slice(1)));
  return ENTITIES[name] ?? entity;
}

/**
 * The visible text of a storage fragment: tags dropped, entities decoded, whitespace collapsed.
 *
 * @param html - A storage fragment
 * @returns Its text
 */
export function storageText(html: string): string {
  return html
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, (_whole, value: string) => value)
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (entity, name: string) => decodeEntity(entity, name))
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Finds the markup of a document in one linear pass: CDATA sections, comments, and tags, whose quoted attribute values
 * may hold `>`. A `<` that opens nothing complete is text.
 * Complexity: O(N) over the document.
 *
 * @param html - The document
 * @returns The markup, in document order
 */
export function markupTokens(html: string): ReadonlyArray<MarkupToken> {
  const tokens: MarkupToken[] = [];
  for (let index = html.indexOf('<'); index >= 0;) {
    const end = markupEnd(html, index);
    if (end < 0) {
      index = html.indexOf('<', index + 1);
      continue;
    }
    tokens.push({ index, text: html.slice(index, end) });
    index = html.indexOf('<', end);
  }
  return tokens;
}

function markupEnd(html: string, start: number): number {
  for (const [open, close] of [
    ['<![CDATA[', ']]>'],
    ['<!--', '-->'],
  ] as const) {
    if (!html.startsWith(open, start)) continue;
    const at = html.indexOf(close, start + open.length);
    if (at >= 0) return at + close.length;
  }
  let quote: string | undefined;
  for (let i = start + 1; i < html.length; i += 1) {
    const char = html[i];
    if (quote !== undefined) {
      if (char === quote) quote = undefined;
    } else if (char === '"' || char === "'") {
      quote = char;
    } else if (char === '>') {
      return i + 1;
    }
  }
  return -1;
}

/**
 * Parses a Confluence storage document into nodes with the offsets of their source text. Editing later splices those
 * offsets into the original text: the document is never re-serialized.
 *
 * @param html - The storage document
 * @returns The root and every node, in document order
 * @throws Error on a tag that is closed out of order or never closed
 */
export function parseStorage(html: string): { readonly root: StorageNode; readonly nodes: ReadonlyArray<StorageNode> } {
  const root: StorageNode = {
    tag: 'root',
    attrs: {},
    start: 0,
    openEnd: 0,
    closeStart: html.length,
    end: html.length,
    children: [],
  };
  const stack: StorageNode[] = [root];
  const nodes: StorageNode[] = [];
  for (const { text: token, index } of markupTokens(html)) {
    if (token.startsWith('<!') || token.startsWith('<?')) continue;
    if (token.startsWith('</')) {
      const tag = token.slice(2, -1).trim();
      const node = stack.pop();
      if (node?.tag !== tag) throw new Error(`Malformed storage: unexpected closing ${tag}`);
      node.closeStart = index;
      node.end = index + token.length;
      continue;
    }
    const tag = /^<([\w:-]+)/.exec(token)?.[1];
    if (tag === undefined) throw new Error('Malformed storage tag');
    const attrs = Object.fromEntries([...token.matchAll(ATTRIBUTES)].map((m) => [m[1] ?? '', m[2] ?? m[3] ?? '']));
    const parent = stack.at(-1);
    if (parent === undefined) throw new Error('Malformed storage: a tag closes the document');
    const end = index + token.length;
    const node: StorageNode = { tag, attrs, start: index, openEnd: end, closeStart: end, end, children: [], parent };
    parent.children.push(node);
    nodes.push(node);
    if (!token.endsWith('/>') && !VOID_TAGS.has(tag)) stack.push(node);
  }
  if (stack.length !== 1) throw new Error(`Malformed storage: unclosed ${stack[stack.length - 1]?.tag ?? ''}`);
  return { root, nodes };
}

/**
 * The id a plan uses to address a node: its local id, or its macro id.
 *
 * @param node - A storage node
 * @returns The id, when the node has one
 */
export function nodeId(node: StorageNode): string | undefined {
  return node.attrs['ac:local-id'] ?? node.attrs['local-id'] ?? node.attrs['ac:macro-id'];
}

/**
 * The inner source text of a node.
 *
 * @param html - The storage document
 * @param node - A node of it
 * @returns The text between its tags
 */
export function innerHtml(html: string, node: StorageNode): string {
  return html.slice(node.openEnd, node.closeStart);
}

/**
 * Reduces a page to what an agent reads: headings, tables as text rows, macros, and the addressable nodes as text with
 * the section they belong to.
 *
 * @param html - The storage document
 * @returns The inventory
 */
export function storageInventory(html: string): StorageInventory {
  const { nodes } = parseStorage(html);
  const headings = nodes
    .filter((n) => HEADING.test(n.tag))
    .map((n) => ({ start: n.start, title: storageText(innerHtml(html, n)) }));
  const sectionAt = (offset: number): string | undefined => sectionOf(headings, offset);
  return {
    sha256: sha256(html),
    headings: nodes
      .filter((n) => HEADING.test(n.tag))
      .map((n) => ({ tag: n.tag, title: storageText(innerHtml(html, n)) })),
    tables: nodes.filter((n) => n.tag === 'table').map((n) => tableOf(html, n, sectionAt(n.start))),
    macros: nodes
      .filter((n) => n.tag === 'ac:structured-macro')
      .map((n) => {
        const id = nodeId(n);
        return { name: n.attrs['ac:name'] ?? '', ...(id === undefined ? {} : { id }) };
      }),
    nodes: nodes.flatMap((n): EditableNode[] => {
      const id = nodeId(n);
      if (id === undefined || !EDITABLE_TAGS.has(n.tag)) return [];
      const section = sectionAt(n.start);
      return [{ id, tag: n.tag, ...(section === undefined ? {} : { section }), text: storageText(innerHtml(html, n)) }];
    }),
  };
}

function sectionOf(
  headings: ReadonlyArray<{ readonly start: number; readonly title: string }>,
  offset: number,
): string | undefined {
  let title: string | undefined;
  for (const heading of headings) {
    if (heading.start >= offset) break;
    title = heading.title;
  }
  return title;
}

function tableOf(html: string, table: StorageNode, section: string | undefined): StorageTable {
  const rows = table.children
    .flatMap((child) => (child.tag === 'tbody' || child.tag === 'thead' ? child.children : [child]))
    .filter((child) => child.tag === 'tr')
    .map((row) => row.children.filter((cell) => cell.tag === 'th' || cell.tag === 'td'));
  const [first, ...rest] = rows;
  const headerRow = first?.every((cell) => cell.tag === 'th') === true;
  const id = nodeId(table);
  return {
    ...(id === undefined ? {} : { id }),
    ...(section === undefined ? {} : { section }),
    headers: headerRow ? first.map((cell) => storageText(innerHtml(html, cell))) : [],
    rows: (headerRow ? rest : rows).map((row) => row.map((cell) => storageText(innerHtml(html, cell)))),
  };
}
