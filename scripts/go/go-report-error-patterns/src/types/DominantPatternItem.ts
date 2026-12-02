/** Dominant pattern entry in Report A. */
export interface DominantPatternItem {
  readonly pattern: string;
  readonly count: number;
  readonly percentage: number;
  readonly hasTies: boolean;
}
