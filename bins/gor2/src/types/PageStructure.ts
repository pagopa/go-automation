import type { StructureHeading } from './StructureHeading.js';
import type { StructureTable } from './StructureTable.js';

/** The frozen structure of a page: headings, tables and macros. */
export interface PageStructure {
  readonly headings: ReadonlyArray<StructureHeading>;
  readonly tables: ReadonlyArray<StructureTable>;
  readonly macros: ReadonlyArray<string>;
}
