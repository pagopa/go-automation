/** AWS options shared by the commands: the profiles to read with and the region. */
export interface AwsOptions {
  readonly profiles: ReadonlyArray<string>;
  readonly region: string;
  readonly logFallbacksByProfile?: ReadonlyMap<string, ReadonlyArray<string>>;
}
