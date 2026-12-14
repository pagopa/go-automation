import type { EditableNode } from './EditableNode.js';
import type { StorageTable } from './StorageTable.js';

/** The page reduced to what an agent reads: headings, tables and addressable nodes, all as text. */
export interface StorageInventory {
  readonly sha256: string;
  readonly headings: ReadonlyArray<{ readonly tag: string; readonly title: string }>;
  readonly tables: ReadonlyArray<StorageTable>;
  readonly macros: ReadonlyArray<{ readonly name: string; readonly id?: string }>;
  readonly nodes: ReadonlyArray<EditableNode>;
}
