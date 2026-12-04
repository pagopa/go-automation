/**
 * Options for `listFiles`
 *
 * `extension` keeps only the files whose name ends with it, dot included
 * (`'.json'`). `optional` makes a directory that does not exist read as empty,
 * as the `optional` option of the importers does for a file; any other error
 * is thrown either way. `recursive` also lists the files of the subdirectories,
 * as paths relative to the directory (`'send/alarms/a.yaml'`).
 */
export interface GOListFilesOptions {
  readonly extension?: string;
  readonly optional?: boolean;
  readonly recursive?: boolean;
}
