/**
 * How a table's items are written back.
 *
 * `replace` sends a `PutRequest`, which substitutes the whole item: an
 * attribute the file omits is deleted. `merge` sends an `UpdateItem` that sets
 * only the attributes the file names and leaves the rest alone. The reference
 * calls the second one `SyncMode: "UPDATE"` and gives it to exactly one table;
 * reading it as a detail and putting every table through a replace would
 * silently strip attributes off that one.
 */
export type SyncMode = 'replace' | 'merge';
