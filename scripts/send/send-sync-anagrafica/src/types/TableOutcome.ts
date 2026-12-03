import type { TableComparison } from './TableComparison.js';
import type { TableStatus } from './TableStatus.js';

/** The comparison of one table. */
export interface TableOutcome extends TableComparison {
  /** Table name. */
  readonly table: string;

  /** Account the table was read from. */
  readonly account: string;

  /** Profile used to read it. */
  readonly profile: string;

  /** Verdict. */
  readonly status: TableStatus;

  /** One line explaining the verdict. */
  readonly detail: string;
}
