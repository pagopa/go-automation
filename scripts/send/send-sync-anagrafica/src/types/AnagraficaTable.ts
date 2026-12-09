import type { ProtectedKey } from './ProtectedKey.js';
import type { SyncMode } from './SyncMode.js';

/** One anagrafica table, as configs/tables.json declares it. */
export interface AnagraficaTable {
  /** Table name, which is also the name of its configuration file. */
  readonly name: string;

  /** Account owning the table. */
  readonly account: string;

  /** Key schema, in order: one attribute for a simple key, two for a composite. */
  readonly keys: ReadonlyArray<string>;

  /** Items deliberately absent from the repository, when the table has any. */
  readonly protectedKey?: ProtectedKey;

  /**
   * Environments in which the table is defined, or undefined when it is defined in all of them.
   *
   * Not every table exists everywhere: the paper tables are not in `test`, and
   * a table may have no file in the repository for an environment. Outside this
   * list the table is reported as `not-defined` and neither read nor compared.
   * An empty list means no environment defines it yet.
   */
  readonly environments?: ReadonlyArray<string>;

  /** How a sync writes this table's items. */
  readonly syncMode: SyncMode;
}
