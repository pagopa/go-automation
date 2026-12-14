import { GOHTMLFragment } from './GOHTMLFragment.js';
import type { GOHTMLValue } from './GOHTMLValue.js';

const HTML_SPECIAL_CHARS = /[&<>"']/g;
const HTML_ENTITIES: Readonly<Record<string, string>> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#039;',
};

/**
 * Escapes the characters that HTML interprets, so the text is shown as written in element content and in quoted
 * attribute values. Not idempotent: `&amp;` becomes `&amp;amp;`.
 *
 * @param text - Text to insert into an HTML document
 * @returns The text with `& < > " '` replaced by their entities
 *
 * @example
 * ```typescript
 * escapeHtml('<b>"A" & B</b>'); // '&lt;b&gt;&quot;A&quot; &amp; B&lt;/b&gt;'
 * ```
 */
export function escapeHtml(text: string): string {
  return text.replace(HTML_SPECIAL_CHARS, (char) => HTML_ENTITIES[char] ?? char);
}

/**
 * Composes HTML escaping every interpolated value: text and numbers are escaped, fragments from `html` or
 * `rawHtml` are inserted as they are, arrays are concatenated and `false` or `undefined` produce nothing.
 * The escape is safe in element content and in double-quoted attributes that hold plain text; data needs separate
 * handling in unquoted attributes, tag or attribute names, `srcdoc`, event handlers, `style`, `<script>`, `<style>`
 * and URLs.
 *
 * @param strings - Literal parts of the template, inserted as written
 * @param values - Interpolated values
 * @returns The composed fragment
 *
 * @example
 * ```typescript
 * const rows = items.map((item) => html`<tr><td>${item.name}</td><td>${item.count}</td></tr>`);
 * const table = html`<table>${rows}</table>${items.length === 0 && html`<p>Nessun elemento</p>`}`;
 * ```
 */
export function html(strings: TemplateStringsArray, ...values: ReadonlyArray<GOHTMLValue>): GOHTMLFragment {
  let text = strings[0] ?? '';
  for (const [index, value] of values.entries()) {
    text += renderValue(value) + (strings[index + 1] ?? '');
  }
  return new GOHTMLFragment(text);
}

/**
 * Marks text that is already HTML as trusted, so `html` inserts it without escaping. Use it only for markup the
 * caller writes itself, such as a constant style block, never for text that comes from data.
 *
 * @param text - Trusted HTML text
 * @returns The text as a fragment
 *
 * @example
 * ```typescript
 * const page = html`<head>${rawHtml(`<style>${CSS}</style>`)}</head>`;
 * ```
 */
export function rawHtml(text: string): GOHTMLFragment {
  return new GOHTMLFragment(text);
}

function renderValue(value: GOHTMLValue): string {
  if (value === undefined || value === false) return '';
  if (value instanceof GOHTMLFragment) return value.html;
  if (typeof value === 'string') return escapeHtml(value);
  if (typeof value === 'number') return String(value);
  return value.map(renderValue).join('');
}
