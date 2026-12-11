import type { AppendRowOperation } from './AppendRowOperation.js';
import type { InsertAfterOperation } from './InsertAfterOperation.js';
import type { LinkToSectionOperation } from './LinkToSectionOperation.js';
import type { RemoveNodeOperation } from './RemoveNodeOperation.js';
import type { ReplaceTextOperation } from './ReplaceTextOperation.js';
import type { SetCellOperation } from './SetCellOperation.js';

/** One change of a page, written on its text. */
export type EditOperation =
  | ReplaceTextOperation
  | SetCellOperation
  | AppendRowOperation
  | InsertAfterOperation
  | RemoveNodeOperation
  | LinkToSectionOperation;
