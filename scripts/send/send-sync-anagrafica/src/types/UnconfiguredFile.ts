/** A file found on disk that the table map does not declare. */
export interface UnconfiguredFile {
  /** Account directory it was found in. */
  readonly account: string;

  /** Full path. */
  readonly source: string;

  /** File name without its extension, which is what a table would be called. */
  readonly name: string;
}
