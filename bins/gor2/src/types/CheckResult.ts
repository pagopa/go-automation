/** The outcome of one step of `check`. */
export interface CheckResult {
  readonly name: string;
  readonly passed: boolean;
  readonly excerpt?: ReadonlyArray<string>;
}
