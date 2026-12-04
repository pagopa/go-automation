/**
 * Writes an item of the report as a line of Markdown.
 */
export type MarkdownLineFormatter<Item> = (item: Item) => string;
