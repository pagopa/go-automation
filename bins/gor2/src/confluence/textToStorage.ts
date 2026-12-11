const BULLET = /^\s*[-*]\s+(.*)$/;
const NUMBERED = /^\s*\d+[.)]\s+(.*)$/;
const INLINE = /`([^`]+)`|\*\*([^*]+)\*\*/g;

/**
 * Escapes text for a storage document.
 *
 * @param value - Plain text
 * @returns The text with `&`, `<`, `>` and `"` escaped
 */
export function escapeStorage(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/**
 * Converts inline text to storage: `` `code` `` and `**bold**` are the only markup.
 *
 * @param value - One line of text
 * @returns The storage fragment
 */
export function inlineToStorage(value: string): string {
  let result = '';
  let last = 0;
  for (const match of value.matchAll(INLINE)) {
    result += escapeStorage(value.slice(last, match.index));
    result +=
      match[1] === undefined
        ? `<strong>${escapeStorage(match[2] ?? '')}</strong>`
        : `<code>${escapeStorage(match[1])}</code>`;
    last = match.index + match[0].length;
  }
  return result + escapeStorage(value.slice(last));
}

/**
 * Converts text blocks to storage: every line is a paragraph, consecutive `- ` lines a bullet list, consecutive
 * `1. ` lines a numbered list; empty lines are dropped.
 *
 * @param value - The text
 * @returns The storage fragment
 * @throws Error when the text is empty
 */
export function textToStorage(value: string): string {
  const lines = value.split('\n').filter((line) => line.trim() !== '');
  if (lines.length === 0) throw new Error('Empty text');
  let html = '';
  let list: 'ul' | 'ol' | undefined;
  const close = (): void => {
    if (list !== undefined) html += `</${list}>`;
    list = undefined;
  };
  for (const line of lines) {
    const bullet = BULLET.exec(line);
    const numbered = bullet === null ? NUMBERED.exec(line) : null;
    const kind = bullet !== null ? 'ul' : numbered !== null ? 'ol' : undefined;
    if (kind !== list) close();
    if (kind === undefined) {
      html += `<p>${inlineToStorage(line.trim())}</p>`;
      continue;
    }
    if (list === undefined) html += `<${kind}>`;
    list = kind;
    html += `<li><p>${inlineToStorage((bullet ?? numbered)?.[1] ?? '')}</p></li>`;
  }
  close();
  return html;
}
