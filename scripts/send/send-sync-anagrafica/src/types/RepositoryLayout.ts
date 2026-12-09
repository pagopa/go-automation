/** Options naming the layout of the configuration repository. */
export interface RepositoryLayout {
  /** Local checkout of pn-configuration. */
  readonly configPath: string;

  /** Environment directory. */
  readonly env: string;

  /** Per-account configuration directory inside an environment. */
  readonly confDir: string;

  /** Table-file directory inside an account. */
  readonly dynamodbDir: string;
}
