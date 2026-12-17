import type { AppliedChange } from '../types/AppliedChange.js';
import type { AppliedPlan } from '../types/AppliedPlan.js';
import type { ChangelogOutcome } from '../types/ChangelogOutcome.js';
import type { ChangelogAuthor } from '../types/ChangelogAuthor.js';
import type { EditOperation } from '../types/EditOperation.js';
import type { EditPlan } from '../types/EditPlan.js';
import type { LinkToSectionOperation } from '../types/LinkToSectionOperation.js';
import type { MarkupPiece } from '../types/MarkupPiece.js';
import type { StorageNode } from '../types/StorageNode.js';
import { contentChecks, rowCells, structuralChecks, tableHeaders, tableRows } from './structure.js';
import { decodeEntity, innerHtml, markupTokens, nodeId, parseStorage, storageText } from './storage.js';
import { escapeStorage, inlineToStorage, textToStorage } from './textToStorage.js';

const HEADING = /^h[1-6]$/;
const REVISIONS_TITLE = 'revisioni';
const INSERT_ANCHORS = new Set(['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'table', 'ac:structured-macro']);
const MAX_REVISION = 300;
const ACCOUNT_ID = /^[\w:-]+$/;
const ENTITY = /&(#x[\da-f]+|#\d+|\w+);/gi;
const CDATA_OPEN = '<![CDATA[';
const LINK = /<ac:link\b([^>]*)>((?:(?!<\/ac:link>)[\s\S])*?)<ac:link-body>([\s\S]*?)<\/ac:link-body>\s*<\/ac:link>/g;
/** A link pasted as a plain URL. */
const URL_LINK = /<a\b([^>]*)>((?:(?!<\/a>)[\s\S])*)<\/a>/g;
const CDATA_CLOSE = ']]>';

/**
 * Reads `plan.json`, checking its shape.
 *
 * @param value - The parsed JSON
 * @returns The plan
 * @throws Error naming the first field that is wrong
 */
export function parseEditPlan(value: unknown): EditPlan {
  if (typeof value !== 'object' || value === null) throw new Error('plan: an object is required');
  const plan = value as Record<string, unknown>;
  const revision = plan['revision'];
  if (typeof revision !== 'string' || revision.trim() === '' || revision.length > MAX_REVISION) {
    throw new Error(`plan.revision: one line of 1..${String(MAX_REVISION)} characters is required`);
  }
  if (!Array.isArray(plan['operations'])) throw new Error('plan.operations: an array is required');
  const operations = (plan['operations'] as unknown[]).map((operation, index) => checkOperation(operation, index));
  return { operations, revision: revision.trim() };
}

/**
 * Applies a plan to a page by splicing only the parts it touches, then adds or merges the changelog line and checks
 * structure and content. The document is never re-serialized.
 *
 * @param original - The storage of the page as read
 * @param plan - The plan
 * @param author - Account and day of the changelog line
 * @param forbiddenTerms - Terms the edit must not add (profiles, known error codes)
 * @returns The body to publish, the baseline for the checks and the changes
 * @throws Error when an operation does not apply or a check fails
 */
export function applyEditPlan(
  original: string,
  plan: EditPlan,
  author: ChangelogAuthor,
  forbiddenTerms: ReadonlyArray<string>,
): AppliedPlan {
  if (!ACCOUNT_ID.test(author.accountId)) throw new Error('Invalid author account id');
  let html = original;
  let baseline = original;
  const changes: AppliedChange[] = [];
  for (const [index, operation] of plan.operations.entries()) {
    try {
      const applied = applyOperation(html, operation);
      html = applied.html;
      changes.push(applied.change);
      if (operation.op === 'remove-node') baseline = applyOperation(baseline, operation).html;
    } catch (error: unknown) {
      throw new Error(
        `operations[${String(index)}] ${operation.op}: ${error instanceof Error ? error.message : String(error)}`,
        {
          cause: error,
        },
      );
    }
  }
  const changelog = addChangelogLine(html, plan.revision, author);
  const errors = [
    ...structuralChecks(baseline, changelog.html),
    ...contentChecks(original, changelog.html, forbiddenTerms),
  ];
  if (errors.length > 0) throw new Error(errors.join('; '));
  return { body: changelog.html, baseline, changes, changelog: changelog.kind };
}

function applyOperation(
  html: string,
  operation: EditOperation,
): { readonly html: string; readonly change: AppliedChange } {
  switch (operation.op) {
    case 'replace': {
      const node = nodeById(html, operation.node);
      const before = storageText(innerHtml(html, node));
      const [start, end, inCode] = locateText(html, node, operation.find, operation.occurrence);
      const next = splice(html, start, end, inCode ? codeText(operation.replace) : inlineToStorage(operation.replace));
      return { html: next, change: change(operation, next, nodeById(next, operation.node), before) };
    }
    case 'link-to-section': {
      const node = nodeById(html, operation.node);
      const before = storageText(innerHtml(html, node));
      const [start, end, replacement] = sectionLink(html, node, operation);
      const next = splice(html, start, end, replacement);
      return { html: next, change: change(operation, next, nodeById(next, operation.node), before) };
    }
    case 'set-cell': {
      const cell = cellOf(html, operation.table, operation.row, operation.column);
      const before = storageText(innerHtml(html, cell));
      if (before !== operation.expect) throw new Error(`the cell reads "${before.slice(0, 120)}"`);
      const next = splice(html, cell.openEnd, cell.closeStart, textToStorage(operation.text));
      return {
        html: next,
        change: {
          op: operation.op,
          target: `${operation.table}[${String(operation.row)}]`,
          before,
          after: storageText(textToStorage(operation.text)),
        },
      };
    }
    case 'append-row': {
      const table = tableByRef(html, operation.table);
      const rows = tableRows(table);
      const model = rowCells(rows[rows.length - 1]);
      if (model.length !== operation.cells.length) {
        throw new Error(`the table has ${String(model.length)} columns, the row ${String(operation.cells.length)}`);
      }
      const row = `<tr>${model.map((cell, index) => `<${cell.tag}>${textToStorage(operation.cells[index] ?? '')}</${cell.tag}>`).join('')}</tr>`;
      const at = (table.children.find((child) => child.tag === 'tbody') ?? table).closeStart;
      return {
        html: splice(html, at, at, row),
        change: { op: operation.op, target: operation.table, before: '', after: operation.cells.join(' | ') },
      };
    }
    case 'insert-after': {
      const node = nodeById(html, operation.node);
      if (!INSERT_ANCHORS.has(node.tag)) throw new Error(`cannot insert after a ${node.tag}`);
      const before = storageText(innerHtml(html, node));
      if (before !== operation.expect) throw new Error(`the node reads "${before.slice(0, 120)}"`);
      const inserted = textToStorage(operation.text);
      return {
        html: splice(html, node.end, node.end, inserted),
        change: { op: operation.op, target: operation.node, before: '', after: storageText(inserted) },
      };
    }
    case 'remove-node': {
      const node = nodeById(html, operation.node);
      const before = storageText(innerHtml(html, node));
      if (before !== operation.expect) throw new Error(`the node reads "${before.slice(0, 120)}"`);
      return {
        html: splice(html, node.start, node.end, ''),
        change: { op: operation.op, target: operation.node, before, after: '' },
      };
    }
    default:
      throw new Error('unknown operation');
  }
}

function change(operation: EditOperation, html: string, node: StorageNode, before: string): AppliedChange {
  return {
    op: operation.op,
    target: 'node' in operation ? operation.node : '',
    before,
    after: storageText(innerHtml(html, node)),
  };
}

function addChangelogLine(
  html: string,
  revision: string,
  author: ChangelogAuthor,
): { readonly html: string; readonly kind: ChangelogOutcome } {
  const { nodes } = parseStorage(html);
  const table = revisionsTable(html, nodes);
  const row = `<tr><th><p><strong>${escapeStorage(author.date)}</strong></p></th><td><p><ac:link><ri:user ri:account-id="${escapeStorage(author.accountId)}" /></ac:link></p></td><td><p>${escapeStorage(revision)}</p></td></tr>`;
  if (table === undefined) {
    return {
      html: `${html}<h2>Revisioni</h2><table><tbody>${row}</tbody></table>`,
      kind: 'section-added',
    };
  }
  const rows = tableRows(table);
  for (const existing of [...rows].reverse()) {
    const [date, who, description] = rowCells(existing);
    if (date === undefined || who === undefined || description === undefined) continue;
    const signed = innerHtml(html, who).includes(`ri:account-id="${author.accountId}"`);
    if (storageText(innerHtml(html, date)) !== author.date || !signed) continue;
    const merged = `${storageText(innerHtml(html, description)).replace(/[\s.;]+$/, '')}; ${revision}`;
    return {
      html: splice(html, description.openEnd, description.closeStart, `<p>${escapeStorage(merged)}</p>`),
      kind: 'merged',
    };
  }
  const at = (table.children.find((child) => child.tag === 'tbody') ?? table).closeStart;
  return { html: splice(html, at, at, row), kind: 'added' };
}

function revisionsTable(html: string, nodes: ReadonlyArray<StorageNode>): StorageNode | undefined {
  let inRevisions = false;
  let found: StorageNode | undefined;
  for (const node of nodes) {
    if (HEADING.test(node.tag)) inRevisions = storageText(innerHtml(html, node)).toLowerCase() === REVISIONS_TITLE;
    else if (inRevisions && node.tag === 'table' && rowCells(tableRows(node)[0]).length === 3) found = node;
  }
  return found;
}

function nodeById(html: string, id: string): StorageNode {
  const matches = parseStorage(html).nodes.filter((node) => nodeId(node) === id);
  const [match] = matches;
  if (matches.length !== 1 || match === undefined) throw new Error(`node ${id}: ${String(matches.length)} matches`);
  return match;
}

function tableByRef(html: string, ref: string): StorageNode {
  const { nodes } = parseStorage(html);
  let section: string | undefined;
  const matches: StorageNode[] = [];
  for (const node of nodes) {
    if (HEADING.test(node.tag)) section = storageText(innerHtml(html, node));
    else if (node.tag === 'table' && (nodeId(node) === ref || section === ref)) matches.push(node);
  }
  const [match] = matches;
  if (matches.length !== 1 || match === undefined) {
    throw new Error(`table ${ref}: ${String(matches.length)} matches; use the table id`);
  }
  return match;
}

function cellOf(html: string, ref: string, row: number, column: string | number): StorageNode {
  const table = tableByRef(html, ref);
  const headers = tableHeaders(html, table);
  const rows = tableRows(table).slice(headers.length > 0 ? 1 : 0);
  const index = typeof column === 'number' ? column - 1 : headers.indexOf(column);
  if (index < 0) throw new Error(`column ${String(column)} not found; headers: ${headers.join(' | ')}`);
  const cell = rowCells(rows[row - 1])[index];
  if (cell === undefined) throw new Error(`no cell at row ${String(row)}, column ${String(column)}`);
  return cell;
}

/**
 * Finds the one occurrence of a text inside a node, or the one asked for by number, and returns its source offsets, and whether it is the text of a
 * code block (a CDATA section). The text is compared as the agent reads it (entities decoded, whitespace as single
 * spaces) and must not cross a tag.
 */
function locateText(
  html: string,
  node: StorageNode,
  find: string,
  occurrence?: number,
): readonly [number, number, boolean] {
  if (find === '') throw new Error('find is empty');
  const chars: string[] = [];
  const starts: number[] = [];
  const ends: number[] = [];
  const runs: number[] = [];
  const code = new Set<number>();
  let run = 0;
  let offset = node.openEnd;
  const pushText = (text: string, from: number): void => {
    for (let i = 0; i < text.length; i += 1) {
      chars.push(/\s/.test(text[i] ?? '') ? ' ' : (text[i] ?? ''));
      starts.push(from + i);
      ends.push(from + i + 1);
      runs.push(run);
    }
  };
  const inner = innerHtml(html, node);
  for (const piece of markupAndEntities(inner)) {
    pushText(inner.slice(offset - node.openEnd, piece.index), offset);
    const at = node.openEnd + piece.index;
    if (piece.entity === undefined && piece.text.startsWith(CDATA_OPEN)) {
      run += 1;
      const from = chars.length;
      pushText(piece.text.slice(CDATA_OPEN.length, -CDATA_CLOSE.length), at + CDATA_OPEN.length);
      for (let i = from; i < chars.length; i += 1) code.add(i);
      run += 1;
    } else if (piece.entity === undefined) {
      run += 1;
    } else {
      const decoded = decodeEntity(piece.text, piece.entity);
      for (const char of decoded) {
        chars.push(/\s/.test(char) ? ' ' : char);
        starts.push(at);
        ends.push(at + piece.text.length);
        runs.push(run);
      }
    }
    offset = at + piece.text.length;
  }
  pushText(inner.slice(offset - node.openEnd), offset);
  const text = chars.join('');
  const wanted = find.replace(/\s+/g, ' ');
  let first = text.indexOf(wanted);
  if (first < 0) throw new Error(`"${find.slice(0, 80)}" not found in the node`);
  if (occurrence === undefined && text.indexOf(wanted, first + 1) >= 0)
    throw new Error(`"${find.slice(0, 80)}" occurs more than once: make it longer, or give its occurrence`);
  for (let count = 1; count < (occurrence ?? 1); count += 1) {
    first = text.indexOf(wanted, first + 1);
    if (first < 0) throw new Error(`"${find.slice(0, 80)}" occurs only ${String(count)} times in the node`);
  }
  const last = first + wanted.length - 1;
  if (runs[first] !== runs[last])
    throw new Error(`"${find.slice(0, 80)}" crosses a formatting tag: replace a smaller part`);
  const start = starts[first];
  const end = ends[last];
  if (start === undefined || end === undefined) throw new Error(`"${find.slice(0, 80)}" is outside the node`);
  return [start, end, code.has(first)];
}

/** The replacement text of a code block, written as it is: a CDATA section cannot hold its own end marker. */
function codeText(text: string): string {
  if (text.includes(CDATA_CLOSE)) throw new Error(`the text of a code block cannot contain "${CDATA_CLOSE}"`);
  return text;
}

/** The markup of a fragment and the entities of its text, in order: an entity inside a tag is part of the tag. */
function markupAndEntities(inner: string): ReadonlyArray<MarkupPiece> {
  const pieces: MarkupPiece[] = [];
  let gap = 0;
  for (const token of [...markupTokens(inner), { index: inner.length, text: '' }]) {
    for (const match of inner.slice(gap, token.index).matchAll(ENTITY)) {
      pieces.push({
        index: gap + match.index,
        text: match[0],
        ...(match[1] === undefined ? {} : { entity: match[1] }),
      });
    }
    if (token.text !== '') pieces.push(token);
    gap = token.index + token.text.length;
  }
  return pieces;
}

/**
 * Finds the one link of a node whose text is `operation.link` and rewrites it as a link to a heading of the same page,
 * keeping its local id and, without a new text, its text markup.
 */
function sectionLink(
  html: string,
  node: StorageNode,
  operation: LinkToSectionOperation,
): readonly [number, number, string] {
  const headings = parseStorage(html).nodes.filter(
    (candidate) => HEADING.test(candidate.tag) && storageText(innerHtml(html, candidate)) === operation.section,
  );
  if (headings.length !== 1) throw new Error(`section "${operation.section}": ${String(headings.length)} headings`);
  const inner = innerHtml(html, node);
  const links = [
    ...[...inner.matchAll(LINK)].map((match) => ({ match, attributes: match[1] ?? '', body: match[3] ?? '' })),
    ...[...inner.matchAll(URL_LINK)].map((match) => ({ match, attributes: match[1] ?? '', body: match[2] ?? '' })),
  ].filter(({ body }) => storageText(body) === operation.link);
  const [link] = links;
  if (links.length !== 1 || link === undefined) {
    throw new Error(`link "${operation.link}": ${String(links.length)} matches in the node`);
  }
  const localId = /\blocal-id="([^"]*)"/.exec(link.attributes)?.[1];
  const body = operation.text === undefined ? link.body : escapeStorage(operation.text);
  const anchor = escapeStorage(operation.section.trim().replace(/\s+/g, '-'));
  const replacement = `<ac:link${localId === undefined ? '' : ` ac:local-id="${localId}"`} ac:anchor="${anchor}"><ac:link-body>${body}</ac:link-body></ac:link>`;
  const start = node.openEnd + link.match.index;
  return [start, start + link.match[0].length, replacement];
}

function splice(html: string, start: number, end: number, replacement: string): string {
  return html.slice(0, start) + replacement + html.slice(end);
}

function checkOperation(value: unknown, index: number): EditOperation {
  const at = `plan.operations[${String(index)}]`;
  if (typeof value !== 'object' || value === null) throw new Error(`${at}: an object is required`);
  const op = value as Record<string, unknown>;
  const text = (field: string, allowEmpty = false): string => {
    const content = op[field];
    if (typeof content !== 'string' || (!allowEmpty && content === ''))
      throw new Error(`${at}.${field}: text is required`);
    return content;
  };
  switch (op['op']) {
    case 'replace': {
      const occurrence = op['occurrence'];
      if (occurrence !== undefined && (!Number.isInteger(occurrence) || Number(occurrence) < 1))
        throw new Error(`${at}.occurrence: an integer from 1`);
      return {
        op: 'replace',
        node: text('node'),
        find: text('find'),
        replace: text('replace', true),
        ...(occurrence === undefined ? {} : { occurrence: Number(occurrence) }),
      };
    }
    case 'set-cell': {
      const row = op['row'];
      const column = op['column'];
      if (typeof row !== 'number' || !Number.isInteger(row) || row < 1) throw new Error(`${at}.row: an integer from 1`);
      if (typeof column !== 'string' && typeof column !== 'number')
        throw new Error(`${at}.column: a header or a number`);
      return { op: 'set-cell', table: text('table'), row, column, expect: text('expect', true), text: text('text') };
    }
    case 'append-row': {
      const cells = op['cells'];
      if (!Array.isArray(cells) || !cells.every((cell) => typeof cell === 'string')) {
        throw new Error(`${at}.cells: an array of texts is required`);
      }
      return { op: 'append-row', table: text('table'), cells };
    }
    case 'insert-after':
      return { op: 'insert-after', node: text('node'), expect: text('expect', true), text: text('text') };
    case 'remove-node':
      return { op: 'remove-node', node: text('node'), expect: text('expect', true) };
    case 'link-to-section':
      return {
        op: 'link-to-section',
        node: text('node'),
        link: text('link'),
        section: text('section'),
        ...(op['text'] === undefined ? {} : { text: text('text') }),
      };
    default:
      throw new Error(`${at}.op: replace, set-cell, append-row, insert-after, remove-node or link-to-section`);
  }
}
