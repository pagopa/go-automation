/** The source keys a recorded reader listed, so the replayed reader lists the same ones. */
export interface RecordedSources {
  readonly occurrenceId: string;
  readonly scope: string;
  readonly keys: ReadonlyArray<string>;
}
