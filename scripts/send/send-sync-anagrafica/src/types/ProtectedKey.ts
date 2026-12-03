/** Items a table keeps live on purpose, which no configuration file declares. */
export interface ProtectedKey {
  /** Key attribute carrying the protected value. */
  readonly name: string;

  /** Values that are expected to exist live and nowhere else. */
  readonly values: ReadonlyArray<string>;
}
