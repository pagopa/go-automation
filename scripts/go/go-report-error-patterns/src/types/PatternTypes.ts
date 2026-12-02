import type { AlarmOccurrence } from './AlarmOccurrence.js';
import type { DominantPatternItem } from './DominantPatternItem.js';
import type { PatternCoverageItem } from './PatternCoverageItem.js';
import type { PatternEngine } from './PatternEngine.js';
import type { PatternQuery } from './PatternQuery.js';
import type { TiedPatternCombinationItem } from './TiedPatternCombinationItem.js';

/** Configuration file structure for Go Report Error Patterns. */
export interface AlarmPatternConfigFile {
  /** Name of the CloudWatch Alarm */
  readonly alarmName: string;
  /** Start timestamp/date string for alarm history search */
  readonly alarmHistoryStartDate: string | number;
  /** End timestamp/date string for alarm history search */
  readonly alarmHistoryEndDate: string | number;
  /** CloudWatch log group used for pattern analysis */
  readonly logGroup?: string | undefined;
  /** Manual query, which takes precedence over templates */
  readonly query?: PatternQuery | undefined;
  /** Explicit catalog template ID */
  readonly queryTemplate?: string | undefined;
  /** Variables that override values derived from the alarm name */
  readonly queryVariables?: Readonly<Record<string, string | number>> | undefined;
  /** Pattern extraction engine (defaults to drain) */
  readonly patternEngine?: PatternEngine | undefined;
  /** Optional extra seconds to add before and after the analysis window (defaults to 0) */
  readonly timeWindowExtraSeconds?: number | undefined;
  /** Deprecated alias for timeWindowExtraSeconds */
  readonly bufferSeconds?: number | undefined;
  /** Optional AWS profile name for this specific alarm */
  readonly profile?: string | undefined;
  /** Restore stable tokens (defaults to true with Drain and false with CloudWatch) */
  readonly resolveStaticTokens?: boolean | undefined;
}

/**
 * Represents the extracted fields of a single pattern found in an occurrence
 */
export interface ExtractedPatternItem {
  readonly pattern: string;
  readonly ratio?: number | string | undefined;
  readonly sampleCount?: number | undefined;
}

/**
 * Single occurrence query result containing the occurrence and the extracted patterns
 */
export interface OccurrenceQueryResult {
  readonly occurrence: AlarmOccurrence;
  readonly patterns: ReadonlyArray<ExtractedPatternItem>;
}

/**
 * Aggregation result for dominant patterns
 */
export interface DominantPatternAggregation {
  readonly totalOccurrences: number;
  readonly occurrencesWithPatterns: number;
  readonly occurrencesWithoutPatterns: number;
  readonly dominantPatterns: ReadonlyArray<DominantPatternItem>;
}

/**
 * Aggregation result for pattern coverage
 */
export interface PatternCoverageAggregation {
  readonly totalOccurrences: number;
  readonly occurrencesWithPatterns: number;
  readonly occurrencesWithoutPatterns: number;
  readonly patternCoverage: ReadonlyArray<PatternCoverageItem>;
}

/**
 * Aggregation result for tied pattern combinations
 */
export interface TiedCombinationAggregation {
  readonly totalOccurrences: number;
  readonly message: string | null;
  readonly tiedCombinations: ReadonlyArray<TiedPatternCombinationItem>;
}
