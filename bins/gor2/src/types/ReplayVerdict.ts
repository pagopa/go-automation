/** The outcome of one replayed occurrence, as `replay` compares it with the recorded one. */
export interface ReplayVerdict {
  readonly v1: string;
  readonly v2?: string;
  readonly codes?: ReadonlyArray<string>;
  readonly incompleteSources?: Readonly<Record<string, number>>;
  readonly error?: string;
}
