/** Reads AWS through the allowlisted CLI operations. */
export interface AwsReader {
  read(
    service: string,
    operation: string,
    args: ReadonlyArray<string>,
    profile: string,
    region: string,
  ): Promise<unknown>;
}
