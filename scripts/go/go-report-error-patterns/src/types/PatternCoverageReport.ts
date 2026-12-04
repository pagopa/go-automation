import type { OccurrenceAnalysis } from './OccurrenceAnalysis.js';
import type { PatternCoverageItem } from './PatternCoverageItem.js';

/** Report B: Pattern Coverage Report. */
export interface PatternCoverageReport {
  readonly reportType: 'pattern-coverage';
  readonly description: string;
  readonly profile: string;
  readonly alarmName: string;
  readonly totalOccurrences: number;
  readonly occurrencesWithPatterns: number;
  readonly occurrencesWithoutPatterns: number;
  readonly patternCoverage: ReadonlyArray<PatternCoverageItem>;
  readonly occurrences: ReadonlyArray<OccurrenceAnalysis>;
}
