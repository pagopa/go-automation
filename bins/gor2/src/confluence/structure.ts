import type { PageStructure } from '../types/PageStructure.js';
import type { StorageNode } from '../types/StorageNode.js';
import type { StructureHeading } from '../types/StructureHeading.js';
import type { StructureTable } from '../types/StructureTable.js';
import { innerHtml, markupTokens, nodeId, parseStorage, storageText } from './storage.js';

const HEADING = /^h[1-6]$/;
const ANCHOR_OPEN = /^<a[\s>]/i;
const REVISIONS_TITLE = 'Revisioni';
const IGNORED_REFERENCE_ATTRS = new Set(['ac:local-id', 'local-id', 'ri:local-id', 'ri:version-at-save']);
const REFERENCE_TAGS = new Set(['a', 'ri:page', 'ri:user', 'ri:attachment', 'ri:url']);
const FORBIDDEN: ReadonlyArray<readonly [string, RegExp]> = [
  ['local paths or profiles', /\/Users\/[^\s<]*|\/home\/[^\s<]*|\bsso_[\w-]+|\bprofil[oe]\s+(?:SSO|AWS)\b/gi],
  ['credentials or configuration', /CONFLUENCE_API_TOKEN|WATCHTOWER_[A-Z_]+|\.aws\/\w+/g],
  [
    'alarm metric configuration',
    /HTTPCode_\w+|\bMetricName\b|\bMetricStat\b|DatapointsToAlarm|EvaluationPeriods|TreatMissingData|AWS\/ApplicationELB|AWS\/ApiGateway/g,
  ],
  ['account ids or ARNs', /\b\d{12}\b|arn:aws:[\w-]+:[\w-]*:\d{12}:/g],
];

/**
 * The rows of a table, header row included.
 *
 * @param table - A table node
 * @returns Its rows
 */
export function tableRows(table: StorageNode): ReadonlyArray<StorageNode> {
  return table.children
    .flatMap((child) => (child.tag === 'tbody' || child.tag === 'thead' ? child.children : [child]))
    .filter((child) => child.tag === 'tr');
}

/**
 * The cells of a row.
 *
 * @param row - A row node
 * @returns Its `th` and `td` cells
 */
export function rowCells(row: StorageNode | undefined): ReadonlyArray<StorageNode> {
  return row?.children.filter((child) => child.tag === 'th' || child.tag === 'td') ?? [];
}

/**
 * The header texts of a table: its first row when every cell is a `th`, otherwise none.
 *
 * @param html - The storage document
 * @param table - A table node
 * @returns The headers
 */
export function tableHeaders(html: string, table: StorageNode): ReadonlyArray<string> {
  const first = rowCells(tableRows(table)[0]);
  return first.length > 0 && first.every((cell) => cell.tag === 'th')
    ? first.map((cell) => storageText(innerHtml(html, cell)))
    : [];
}

/**
 * The structure of a page that edits must keep.
 *
 * @param html - The storage document
 * @returns Headings, tables (attributes, columns, headers, numbering, row count) and macros
 */
function pageStructure(html: string): PageStructure {
  const { nodes } = parseStorage(html);
  return {
    headings: nodes
      .filter((node) => HEADING.test(node.tag))
      .map((node) => {
        const id = nodeId(node);
        return { tag: node.tag, ...(id === undefined ? {} : { id }), title: storageText(innerHtml(html, node)) };
      }),
    tables: nodes.filter((node) => node.tag === 'table').map((node) => tableStructure(html, node)),
    macros: nodes
      .filter((node) => node.tag === 'ac:structured-macro')
      .map((node) =>
        JSON.stringify({ name: node.attrs['ac:name'], id: nodeId(node), body: macroParameters(html, node) }),
      ),
  };
}

/**
 * Compares the structure of an edited page with the page it started from, the declared removals already applied:
 * headings, table attributes, columns, headers and numbering must be the same, no table may lose rows, every macro
 * must survive unchanged. A standard `Revisioni` section appended at the end is allowed when the page had none.
 *
 * @param baseline - The original page with the declared removals applied
 * @param after - The edited page
 * @returns The violations, empty when the structure is kept
 */
export function structuralChecks(baseline: string, after: string): ReadonlyArray<string> {
  const a = pageStructure(baseline);
  const b = pageStructure(after);
  const headings = [...b.headings];
  const tables = [...b.tables];
  const last = headings[headings.length - 1];
  if (
    !a.headings.some((heading) => heading.title === REVISIONS_TITLE) &&
    last?.title === REVISIONS_TITLE &&
    headings.length === a.headings.length + 1 &&
    tables.length === a.tables.length + 1
  ) {
    headings.pop();
    tables.pop();
  }
  const errors: string[] = [];
  const shape = (list: ReadonlyArray<StructureHeading>): string => JSON.stringify(list.map(({ tag, id }) => [tag, id]));
  if (shape(a.headings) !== shape(headings)) errors.push('Heading structure or identifiers changed');
  if (a.tables.length !== tables.length) errors.push('Table count changed');
  for (const [index, before] of a.tables.entries()) {
    const edited = tables[index];
    if (edited === undefined) continue;
    const { rows: beforeRows, ...beforeShape } = before;
    const { rows: afterRows, ...afterShape } = edited;
    if (JSON.stringify(beforeShape) !== JSON.stringify(afterShape)) {
      errors.push(`Table ${String(index + 1)}: attributes, columns, headers or numbering changed`);
    }
    if (afterRows < beforeRows) errors.push(`Table ${String(index + 1)}: rows removed`);
  }
  const macros = new Set(b.macros);
  for (const macro of a.macros) if (!macros.has(macro)) errors.push(`Macro changed or removed: ${macro.slice(0, 80)}`);
  return errors;
}

/**
 * Looks for content the page must never receive, counting only what the edit added: local paths and profiles,
 * credentials, alarm metric configuration, account ids, and the given terms (profile names, known error codes).
 *
 * @param before - The original page
 * @param after - The edited page
 * @param terms - Further terms that must not be added
 * @returns The violations
 */
export function contentChecks(before: string, after: string, terms: ReadonlyArray<string>): ReadonlyArray<string> {
  const beforeText = `${storageText(before)}\n${before}`;
  const afterText = `${storageText(after)}\n${after}`;
  const errors: string[] = [];
  for (const [label, pattern] of FORBIDDEN) {
    const existing = new Set(beforeText.match(pattern) ?? []);
    if ((afterText.match(pattern) ?? []).some((found) => !existing.has(found))) errors.push(`Adds ${label}`);
  }
  for (const term of terms) {
    if (term !== '' && afterText.includes(term) && !beforeText.includes(term)) errors.push(`Adds a forbidden term`);
  }
  return [...new Set(errors)];
}

/**
 * Checks the page Confluence stored against the one prepared: same structure, same visible text and macro
 * parameters, same references, and the author mention linked in the rendered view. Confluence normalizes ids and
 * entities, so bytes are not compared.
 *
 * @param baseline - The original page with the declared removals applied
 * @param intended - The prepared page
 * @param published - The storage Confluence returned
 * @param view - The rendered view Confluence returned
 * @param authorAccountId - The author of the changelog line
 * @returns The violations
 */
export function publicationChecks(
  baseline: string,
  intended: string,
  published: string,
  view: string,
  authorAccountId: string,
): ReadonlyArray<string> {
  const errors = [...structuralChecks(baseline, published)];
  if (JSON.stringify(semantics(intended)) !== JSON.stringify(semantics(published))) {
    errors.push('Published visible content differs from the prepared page');
  }
  if (JSON.stringify(references(intended)) !== JSON.stringify(references(published))) {
    errors.push('Published references differ from the prepared page');
  }
  if (!mentionLinked(view, authorAccountId)) errors.push('Author mention is not linked in the rendered page');
  return errors;
}

/**
 * The references of a page: links, pages, users, attachments and URLs, without their local ids.
 *
 * @param html - The storage document
 * @returns One string per reference, in document order
 */
export function references(html: string): ReadonlyArray<string> {
  return parseStorage(html)
    .nodes.filter((node) => REFERENCE_TAGS.has(node.tag))
    .map((node) =>
      JSON.stringify([
        node.tag,
        Object.entries(node.attrs)
          .filter(([key]) => !IGNORED_REFERENCE_ATTRS.has(key))
          .map(([key, value]) => [key, storageText(value)])
          .sort(([x = ''], [y = '']) => x.localeCompare(y)),
      ]),
    );
}

function semantics(html: string): unknown {
  const { nodes } = parseStorage(html);
  let visible = html;
  for (const node of nodes.filter((n) => n.tag === 'ac:parameter').reverse()) {
    visible = visible.slice(0, node.start) + visible.slice(node.end);
  }
  return {
    text: storageText(visible),
    macros: nodes.filter((node) => node.tag === 'ac:structured-macro').map((node) => macroParameters(html, node)),
  };
}

function macroParameters(html: string, macro: StorageNode): unknown {
  return {
    name: macro.attrs['ac:name'],
    parameters: macro.children
      .filter((node) => node.tag === 'ac:parameter')
      .map((node) => [node.attrs['ac:name'] ?? '', storageText(innerHtml(html, node))])
      .sort(([x = ''], [y = '']) => x.localeCompare(y)),
  };
}

function tableStructure(html: string, table: StorageNode): StructureTable {
  const sorted = (attrs: Readonly<Record<string, string>>): Record<string, string> =>
    Object.fromEntries(Object.entries(attrs).sort(([x], [y]) => x.localeCompare(y)));
  const id = nodeId(table);
  const numbering: string[] = [];
  const walk = (node: StorageNode): void => {
    if (node.tag === 'td' && (node.attrs['class'] ?? '').split(' ').includes('numberingColumn')) {
      numbering.push(storageText(innerHtml(html, node)));
    }
    for (const child of node.children) walk(child);
  };
  walk(table);
  return {
    ...(id === undefined ? {} : { id }),
    attrs: sorted(table.attrs),
    columns: table.children
      .filter((child) => child.tag === 'colgroup')
      .map((group) => ({ attrs: sorted(group.attrs), cols: group.children.map((col) => sorted(col.attrs)) })),
    headers: tableHeaders(html, table),
    numbering,
    rows: tableRows(table).length,
  };
}

function mentionLinked(view: string, accountId: string): boolean {
  const encoded = encodeURIComponent(accountId);
  for (const { text: anchor } of markupTokens(view).filter((token) => ANCHOR_OPEN.test(token.text))) {
    const attrs = parseStorage(`${anchor}</a>`).nodes[0]?.attrs ?? {};
    const href = attrs['href'] ?? '';
    if (
      attrs['data-account-id'] === accountId ||
      attrs['data-linked-resource-id'] === accountId ||
      href.includes(`/people/${accountId}`) ||
      href.includes(`/people/${encoded}`)
    ) {
      return true;
    }
  }
  return false;
}
