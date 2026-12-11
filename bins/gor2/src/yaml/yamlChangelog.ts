import { isMap, isSeq, parseDocument, Scalar, YAMLMap, YAMLSeq } from 'yaml';
import type { Document } from 'yaml';

import type { YamlChangelogEntry } from '../types/YamlChangelogEntry.js';

const CHANGELOG_BLOCK = 'common/changelog';

/**
 * Adds a line to the `common/changelog` block of a YAML runbook, or merges it with the line of the same day and
 * author, keeping comments and formatting; adds the block at the end of `blocks` when it is missing. The author is
 * written as go-runbooks does: `{{ mention("<alias>") }}`.
 *
 * @param text - The YAML runbook
 * @param entry - Date (YYYY-MM-DD), user alias of `defaults.yaml`, description
 * @returns The new text and what happened
 * @throws Error when the file has no `blocks` sequence
 */
export function addYamlChangelog(
  text: string,
  entry: YamlChangelogEntry,
): { readonly text: string; readonly kind: 'added' | 'merged' | 'unchanged' | 'block-added' } {
  const document = parseDocument(text);
  if (document.errors.length > 0) throw new Error(`The YAML does not parse: ${document.errors[0]?.message ?? ''}`);
  const blocks = document.get('blocks');
  if (!isSeq(blocks)) throw new Error('The runbook has no blocks sequence');
  const author = `{{ mention("${entry.alias}") }}`;
  const block = blocks.items.find((item) => isMap(item) && item.get('block') === CHANGELOG_BLOCK);
  const line = (): YAMLMap => {
    const map = new YAMLMap();
    map.set('date', quoted(entry.date));
    map.set('author', quoted(author));
    map.set('description', quoted(entry.description));
    return map;
  };
  if (!isMap(block)) {
    const vars = new YAMLMap();
    const list = new YAMLSeq();
    list.items.push(line());
    vars.set('changelog', list);
    const added = new YAMLMap();
    added.set('block', CHANGELOG_BLOCK);
    added.set('vars', vars);
    blocks.items.push(added);
    return { text: render(document), kind: 'block-added' };
  }
  const list = block.getIn(['vars', 'changelog']);
  if (!isSeq(list)) {
    const created = new YAMLSeq();
    created.items.push(line());
    block.setIn(['vars', 'changelog'], created);
    return { text: render(document), kind: 'added' };
  }
  const last = list.items[list.items.length - 1];
  if (isMap(last) && last.get('date') === entry.date && last.get('author') === author) {
    const description = last.get('description');
    const current = typeof description === 'string' ? description : '';
    if (current.includes(entry.description)) return { text, kind: 'unchanged' };
    last.set('description', quoted(`${current.replace(/[\s.;]+$/, '')}; ${entry.description}`));
    return { text: render(document), kind: 'merged' };
  }
  list.items.push(line());
  return { text: render(document), kind: 'added' };
}

function quoted(value: string): Scalar<string> {
  const scalar = new Scalar(value);
  scalar.type = Scalar.QUOTE_SINGLE;
  return scalar;
}

function render(document: Document): string {
  return document.toString({ lineWidth: 0 });
}
