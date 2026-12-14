import type { OccurrenceAnalysis } from './OccurrenceAnalysis.js';
import type { TiedPatternCombinationItem } from './TiedPatternCombinationItem.js';

/** Report C: Tied Pattern Combinations Report. */
export interface TiedPatternCombinationsReport {
  readonly reportType: 'tied-pattern-combinations';
  readonly description: string;
  readonly profile: string;
  readonly alarmName: string;
  readonly totalOccurrences: number;
  readonly message: string | null;
  readonly tiedCombinations: ReadonlyArray<TiedPatternCombinationItem>;
  readonly occurrences: ReadonlyArray<OccurrenceAnalysis>;
}
