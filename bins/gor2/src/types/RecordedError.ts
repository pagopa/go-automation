/** An error of a recorded read, with the fields the engine uses to classify it. */
export interface RecordedError {
  readonly name: string;
  readonly message: string;
  readonly code?: string;
}
