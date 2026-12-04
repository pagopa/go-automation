/** What the comparison concluded about one table. */
export type TableStatus =
  /** Repository and table agree on every item. */
  | 'aligned'
  /** They disagree, which is the answer a comparison run asks for. */
  | 'drifted'
  /** The table map says the table is not defined in this environment, so nothing was read. */
  | 'not-defined'
  /** The table is configured but its file is not in the repository. */
  | 'missing-file'
  /** A file exists that configs/tables.json names nowhere. */
  | 'unconfigured'
  /** The file declares an item the table map marks as protected. */
  | 'protected-in-file'
  /** The table could not be read, or the file could not be parsed. */
  | 'failed';
