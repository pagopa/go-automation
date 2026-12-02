import type { DominantPatternItem } from './DominantPatternItem.js';
import type { OccurrenceAnalysis } from './OccurrenceAnalysis.js';

/** Report A: Dominant Pattern Report. */
export interface DominantPatternReport {
  readonly reportType: 'dominant-pattern';
  readonly description: string;
  readonly profile: string;
  readonly alarmName: string;
  readonly totalOccurrences: number;
  readonly occurrencesWithPatterns: number;
  readonly occurrencesWithoutPatterns: number;
  readonly dominantPatterns: ReadonlyArray<DominantPatternItem>;
  readonly occurrences: ReadonlyArray<OccurrenceAnalysis>;
}
