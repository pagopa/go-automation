import type { EditOperation } from './EditOperation.js';

/** `plan.json`: the changes of a page and the line of the changelog that describes them. */
export interface EditPlan {
  readonly operations: ReadonlyArray<EditOperation>;
  readonly revision: string;
}
