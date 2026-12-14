/** The changelog line `yaml-changelog` writes. */
export interface YamlChangelogEntry {
  readonly date: string;
  readonly alias: string;
  readonly description: string;
}
