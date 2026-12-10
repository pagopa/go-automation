/** `scaffold.json`: what `scaffold` created, for `check`. */
export interface ScaffoldRecord {
  readonly donor: string;
  readonly key: string;
  readonly directory: string;
  readonly files: ReadonlyArray<string>;
  readonly aliases: ReadonlyArray<string>;
  readonly donorValues: ReadonlyArray<string>;
}
