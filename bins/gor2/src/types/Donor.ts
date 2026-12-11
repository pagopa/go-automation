/** A catalog runbook found on disk, as a candidate donor. */
export interface Donor {
  readonly key: string;
  readonly product: string;
  readonly family: string;
  readonly dir: string;
  readonly files: ReadonlyArray<string>;
  readonly plain: boolean;
}
