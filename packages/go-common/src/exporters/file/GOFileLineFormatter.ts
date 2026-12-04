/**
 * Renders one item as the text of its line
 * @template TItem - The type of items to export
 */
export type GOFileLineFormatter<TItem> = (item: TItem) => string;
