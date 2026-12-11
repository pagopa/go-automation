import { RunStore } from '../run/RunStore.js';
import type { StorageInventory } from '../types/StorageInventory.js';

const DEFAULT_MAX_CHARS = 3500;
const JSON_VIEWS = new Set(['dossier', 'code', 'drift', 'claims', 'verify-aws', 'watchtower']);

/**
 * Shows one view of a run as text, cut at `maxChars`: a JSON file of the run, the headings or tables of the page, the
 * nodes of a section, or one node.
 *
 * @param dir - The run folder
 * @param view - a JSON file of the run by name, `file:<path>`, `headings`, `tables`, `table:<n>`, `section:<title>` or
 *   `node:<id>`
 * @param maxChars - Cut for the content
 * @returns The result printed on stdout
 */
export async function showRun(
  dir: string,
  view: string,
  maxChars: number = DEFAULT_MAX_CHARS,
): Promise<Record<string, unknown>> {
  const content = await viewContent(dir, view);
  const text = typeof content === 'string' ? content : JSON.stringify(content);
  return {
    ok: true,
    view,
    ...(text.length > maxChars ? { truncated: text.length } : {}),
    content: text.slice(0, maxChars),
  };
}

async function viewContent(dir: string, view: string): Promise<unknown> {
  if (JSON_VIEWS.has(view)) return RunStore.readJson<unknown>(dir, `${view}.json`);
  if (view.startsWith('file:')) return RunStore.readText(dir, view.slice('file:'.length));
  const inventory = await RunStore.readJson<StorageInventory>(dir, 'inventory.json').catch(() => {
    throw new Error(`View ${view} needs a Confluence run`);
  });
  if (view === 'headings') return inventory.headings.map((heading) => `${heading.tag} ${heading.title}`).join('\n');
  if (view === 'tables') {
    return inventory.tables.map((table, index) => ({
      index,
      ...(table.id === undefined ? {} : { id: table.id }),
      section: table.section,
      headers: table.headers,
      rows: table.rows.length,
    }));
  }
  if (view.startsWith('section:')) {
    const title = view.slice('section:'.length).toLowerCase();
    const nodes = inventory.nodes.filter((node) => node.section?.toLowerCase().includes(title) === true);
    if (nodes.length === 0) throw new Error(`No section matches ${title}`);
    return nodes.map((node) => `[${node.id}] ${node.tag}: ${node.text}`).join('\n');
  }
  if (view.startsWith('table:')) {
    const table = inventory.tables[Number(view.slice('table:'.length))];
    if (table === undefined) throw new Error(`No table ${view}`);
    return [table.headers.join(' | '), ...table.rows.map((row) => row.join(' | '))].join('\n');
  }
  if (view.startsWith('node:')) {
    const id = view.slice('node:'.length);
    const node = inventory.nodes.find((candidate) => candidate.id === id);
    if (node === undefined) throw new Error(`No node ${id}`);
    return node;
  }
  throw new Error(`Unknown view ${view}`);
}
