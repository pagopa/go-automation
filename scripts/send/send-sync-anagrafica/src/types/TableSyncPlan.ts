import type { SyncMode } from './SyncMode.js';
import type { SyncWrite } from './SyncWrite.js';

/** What a sync would do to one table. */
export interface TableSyncPlan {
  /** Table name. */
  readonly table: string;

  /** Account owning it. */
  readonly account: string;

  /** Profile it would be written with. */
  readonly profile: string;

  /** Key schema, needed to address an item in merge mode. */
  readonly keys: ReadonlyArray<string>;

  /** How this table's items are written. */
  readonly syncMode: SyncMode;

  /** The writes, in comparison order. */
  readonly writes: ReadonlyArray<SyncWrite>;

  /** Items only the table holds, which no sync removes. */
  readonly untouched: number;
}
