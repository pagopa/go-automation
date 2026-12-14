import {
  escapeLogsInsightsRegexLiteral,
  readRowField,
  type AWSCloudWatchLogsQueryService,
  type AWSCloudWatchLogsTimeRange,
  type GOLogsInsightsResultField,
} from '@pagopa/go-aws/cloudwatch-logs/insights';
import { getErrorMessage } from '@pagopa/go-common/errors';
import type { GOLogger } from '@pagopa/go-common/logging';
import type { AlarmOccurrence } from '../types/AlarmOccurrence.js';
import type { PatternQuery } from '../types/PatternQuery.js';
import type {
  ExtractedPatternItem,
  OccurrenceQueryResult,
  DominantPatternAggregation,
  PatternCoverageAggregation,
  TiedCombinationAggregation,
} from '../types/PatternTypes.js';

import { composeWindowFilter, toQueryRange } from './occurrence-windows.js';
import { composePatternQuery } from './query-templates.js';

export type { OccurrenceQueryResult } from '../types/PatternTypes.js';

/**
 * Converts a raw ratio (which may be a number, numeric string, or undefined/invalid)
 * into a valid number, or null if it cannot be converted.
 */
export function toComparableRatio(ratio: number | string | undefined): number | null {
  if (ratio === undefined || ratio === null) {
    return null;
  }
  const n = typeof ratio === 'number' ? ratio : Number(ratio);
  return Number.isNaN(n) ? null : n;
}

/**
 * Rounds a number to a specified number of decimal places (default 4) for floating point safety.
 */
export function roundToDecimals(value: number, decimals = 4): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

/**
 * Extracts ratio, sampleCount, and pattern from a CloudWatch Logs Insights result row.
 * Handles both named fields (@ratio, @sampleCount, @pattern) and positional indices
 * (1 for ratio, 5 for sampleCount, 8 for pattern).
 */
export function extractPatternFromRow(row: ReadonlyArray<GOLogsInsightsResultField>): ExtractedPatternItem | null {
  // Pattern field: @pattern or index 8 (0-based: 7 or 8 depending on index offset)
  const patternVal =
    readRowField(row, '@pattern') ??
    readRowField(row, 'pattern') ??
    readRowField(row, '@message') ??
    readRowField(row, 'message') ??
    row[7]?.value ??
    row[8]?.value;

  if (!patternVal) {
    return null;
  }

  // Ratio field: @ratio or index 1 (0-based: 0 or 1)
  const rawRatio =
    readRowField(row, '@ratio') ??
    readRowField(row, 'ratio') ??
    (row[0]?.value !== undefined && !isNaN(Number(row[0].value)) ? row[0].value : undefined) ??
    (row[1]?.value !== undefined && !isNaN(Number(row[1].value)) ? row[1].value : undefined);

  // SampleCount field: @sampleCount or index 5 (0-based: 4 or 5)
  const rawSampleCount =
    readRowField(row, '@sampleCount') ??
    readRowField(row, 'sampleCount') ??
    readRowField(row, '@count') ??
    readRowField(row, 'count') ??
    (row[4]?.value !== undefined && !isNaN(Number(row[4].value)) ? row[4].value : undefined) ??
    (row[5]?.value !== undefined && !isNaN(Number(row[5].value)) ? row[5].value : undefined);

  const ratio = rawRatio !== undefined ? (isNaN(Number(rawRatio)) ? rawRatio : Number(rawRatio)) : undefined;
  const sampleCount = rawSampleCount !== undefined ? Number(rawSampleCount) : undefined;

  return {
    pattern: patternVal,
    ratio,
    sampleCount,
  };
}

/**
 * Collects the ratios that can be compared, skipping missing or non-numeric values.
 */
function comparableRatios(patterns: ReadonlyArray<ExtractedPatternItem>): number[] {
  return patterns.flatMap((p) => {
    const ratio = toComparableRatio(p.ratio);
    return ratio === null ? [] : [ratio];
  });
}

/**
 * Collects the sample counts that are present and numeric.
 */
function validSampleCounts(patterns: ReadonlyArray<ExtractedPatternItem>): number[] {
  return patterns.flatMap((p) => (p.sampleCount === undefined || Number.isNaN(p.sampleCount) ? [] : [p.sampleCount]));
}

/**
 * Extracts the dominant pattern for a single occurrence.
 * Priority:
 * 1. Pattern with highest numeric ratio.
 * 2. Fallback: Pattern with highest sampleCount (if no numeric ratio available).
 * 3. Ties: First pattern in array sharing the max value (ratios rounded to 4 decimals).
 * Returns null if no patterns are present.
 */
export function extractDominantPattern(result: OccurrenceQueryResult): ExtractedPatternItem | null {
  if (result.patterns.length === 0) {
    return null;
  }

  const ratios = comparableRatios(result.patterns);

  if (ratios.length > 0) {
    const roundedMaxRatio = roundToDecimals(Math.max(...ratios), 4);

    const dominant = result.patterns.find((p) => {
      const r = toComparableRatio(p.ratio);
      return r !== null && roundToDecimals(r, 4) === roundedMaxRatio;
    });

    return dominant ?? null;
  }

  // Fallback to sampleCount
  const sampleCounts = validSampleCounts(result.patterns);

  if (sampleCounts.length > 0) {
    const maxSample = Math.max(...sampleCounts);
    const dominant = result.patterns.find((p) => p.sampleCount === maxSample);
    return dominant ?? null;
  }

  return result.patterns[0] ?? null;
}

/**
 * Checks whether an occurrence has a tie (2 or more patterns sharing the maximum ratio or sampleCount).
 */
export function isTiedOccurrence(result: OccurrenceQueryResult): boolean {
  if (result.patterns.length < 2) {
    return false;
  }

  const ratios = comparableRatios(result.patterns);

  if (ratios.length > 0) {
    if (ratios.length < 2) {
      return false;
    }
    const roundedMaxRatio = roundToDecimals(Math.max(...ratios), 4);
    const tiedCount = ratios.filter((r) => roundToDecimals(r, 4) === roundedMaxRatio).length;
    return tiedCount >= 2;
  }

  // Fallback to sampleCount
  const sampleCounts = validSampleCounts(result.patterns);

  if (sampleCounts.length >= 2) {
    const maxSample = Math.max(...sampleCounts);
    const tiedCount = sampleCounts.filter((count) => count === maxSample).length;
    return tiedCount >= 2;
  }

  return false;
}

/**
 * Returns the patterns involved in a tie for an occurrence.
 * If there is no tie, returns an empty array.
 */
export function extractTiedPatterns(result: OccurrenceQueryResult): ExtractedPatternItem[] {
  if (!isTiedOccurrence(result)) {
    return [];
  }

  const ratios = comparableRatios(result.patterns);

  if (ratios.length > 0) {
    const roundedMaxRatio = roundToDecimals(Math.max(...ratios), 4);
    return result.patterns.filter((p) => {
      const r = toComparableRatio(p.ratio);
      return r !== null && roundToDecimals(r, 4) === roundedMaxRatio;
    });
  }

  // Fallback to sampleCount
  const sampleCounts = validSampleCounts(result.patterns);

  if (sampleCounts.length > 0) {
    const maxSample = Math.max(...sampleCounts);
    return result.patterns.filter((p) => p.sampleCount === maxSample);
  }

  return [];
}

/**
 * Aggregates dominant patterns across occurrences.
 * Total percentage is calculated over totalOccurrences.
 */
export function aggregateDominantPatterns(results: ReadonlyArray<OccurrenceQueryResult>): DominantPatternAggregation {
  const totalOccurrences = results.length;
  const occurrencesWithPatterns = results.filter((r) => r.patterns.length > 0).length;
  const occurrencesWithoutPatterns = totalOccurrences - occurrencesWithPatterns;

  const countMap = new Map<string, { count: number; hasTies: boolean }>();

  for (const res of results) {
    const dominant = extractDominantPattern(res);
    if (dominant !== null) {
      const tied = isTiedOccurrence(res);
      const existing = countMap.get(dominant.pattern);
      if (existing) {
        existing.count += 1;
        if (tied) {
          existing.hasTies = true;
        }
      } else {
        countMap.set(dominant.pattern, { count: 1, hasTies: tied });
      }
    }
  }

  const dominantPatterns = Array.from(countMap.entries()).map(([pattern, data]) => ({
    pattern,
    count: data.count,
    percentage: totalOccurrences > 0 ? (data.count / totalOccurrences) * 100 : 0,
    hasTies: data.hasTies,
  }));

  dominantPatterns.sort((a, b) => {
    if (b.count !== a.count) {
      return b.count - a.count;
    }
    return a.pattern.localeCompare(b.pattern);
  });

  return {
    totalOccurrences,
    occurrencesWithPatterns,
    occurrencesWithoutPatterns,
    dominantPatterns,
  };
}

/**
 * Aggregates pattern coverage across occurrences (in how many distinct occurrences each pattern appeared).
 * Total percentage is calculated over totalOccurrences.
 */
export function aggregatePatternCoverage(results: ReadonlyArray<OccurrenceQueryResult>): PatternCoverageAggregation {
  const totalOccurrences = results.length;
  const occurrencesWithPatterns = results.filter((r) => r.patterns.length > 0).length;
  const occurrencesWithoutPatterns = totalOccurrences - occurrencesWithPatterns;

  const countMap = new Map<string, number>();

  for (const res of results) {
    const uniquePatterns = new Set(res.patterns.map((p) => p.pattern));
    for (const pattern of uniquePatterns) {
      countMap.set(pattern, (countMap.get(pattern) ?? 0) + 1);
    }
  }

  const patternCoverage = Array.from(countMap.entries()).map(([pattern, count]) => ({
    pattern,
    count,
    percentage: totalOccurrences > 0 ? (count / totalOccurrences) * 100 : 0,
  }));

  patternCoverage.sort((a, b) => {
    if (b.count !== a.count) {
      return b.count - a.count;
    }
    return a.pattern.localeCompare(b.pattern);
  });

  return {
    totalOccurrences,
    occurrencesWithPatterns,
    occurrencesWithoutPatterns,
    patternCoverage,
  };
}

/**
 * Aggregates combinations of tied patterns across occurrences.
 * Total percentage is calculated over totalOccurrences.
 */
export function aggregateTiedCombinations(results: ReadonlyArray<OccurrenceQueryResult>): TiedCombinationAggregation {
  const totalOccurrences = results.length;
  const combinationMap = new Map<string, { patterns: string[]; count: number }>();

  for (const res of results) {
    if (isTiedOccurrence(res)) {
      const tied = extractTiedPatterns(res);
      const sortedPatterns = tied.map((p) => p.pattern).sort();
      const key = JSON.stringify(sortedPatterns);
      const existing = combinationMap.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        combinationMap.set(key, { patterns: sortedPatterns, count: 1 });
      }
    }
  }

  if (combinationMap.size === 0) {
    return {
      totalOccurrences,
      message: 'Nessuna occorrenza con pattern in pareggio rilevata.',
      tiedCombinations: [],
    };
  }

  const tiedCombinations = Array.from(combinationMap.values()).map((item) => ({
    patterns: item.patterns,
    count: item.count,
    percentage: totalOccurrences > 0 ? (item.count / totalOccurrences) * 100 : 0,
  }));

  tiedCombinations.sort((a, b) => {
    if (b.count !== a.count) {
      return b.count - a.count;
    }
    return a.patterns.join(' + ').localeCompare(b.patterns.join(' + '));
  });

  return {
    totalOccurrences,
    message: null,
    tiedCombinations,
  };
}

/**
 * Queries CloudWatch for native patterns in one occurrence, with one query over its windows.
 * @param logsService - Logs Insights reader
 * @param logGroup - Group to search
 * @param source - Pipeline and field of the native pattern query
 * @param occurrence - Occurrence and its windows
 * @returns Patterns and their counts in the occurrence
 */
export async function queryPatternsForOccurrence(
  logsService: Pick<AWSCloudWatchLogsQueryService, 'queryWithStatistics'>,
  logGroup: string,
  source: PatternQuery,
  occurrence: AlarmOccurrence,
): Promise<OccurrenceQueryResult> {
  // Every page, or an error: a missing page would silently drop patterns from the reports.
  const { rows } = await logsService.queryWithStatistics(
    [logGroup],
    composePatternQuery(source, occurrence.queryWindows),
    toQueryRange(occurrence.queryWindows),
    { paginateResults: true },
  );
  const patterns = rows.flatMap((row) => {
    const pattern = extractPatternFromRow(row);
    return pattern === null ? [] : [pattern];
  });
  return { occurrence, patterns };
}

/**
 * Builds an anchored parse and statistics query using the original pipeline and field, restricted to the windows
 * of one occurrence.
 * @param pattern - Native CloudWatch pattern
 * @param source - Resolved pipeline and pattern field
 * @param windows - Windows of the occurrence
 * @returns Resolution query and capture count, or null for a pattern without wildcards
 */
export function buildPatternResolutionQuery(
  pattern: string,
  source: PatternQuery,
  windows: ReadonlyArray<AWSCloudWatchLogsTimeRange>,
): { readonly query: string; readonly tokenCount: number } | null {
  const parts = pattern.split('<*>').map(escapeLogsInsightsRegexLiteral);
  const tokenCount = parts.length - 1;
  if (tokenCount === 0) return null;

  const regex = parts
    .slice(1)
    .reduce((prefix, literal, index) => `${prefix}(?<t${index}>.*?)${literal}`, parts[0] ?? '');
  const stats = Array.from(
    { length: tokenCount },
    (_, index) => `count_distinct(t${index}) as cd${index}, earliest(t${index}) as v${index}`,
  );
  return {
    query: [
      ...source.lines,
      composeWindowFilter(windows),
      `parse ${source.patternField} /^${regex}$/`,
      'filter ispresent(t0)',
      `stats ${stats.join(', ')}`,
    ].join('\n| '),
    tokenCount,
  };
}

/**
 * Replaces the placeholders whose values are stable across every occurrence, with one query per occurrence over
 * its windows.
 * @param logsService - Logs Insights reader
 * @param logGroup - Group to search
 * @param pattern - Native CloudWatch pattern
 * @param occurrenceWindows - Windows of each occurrence where the pattern appeared
 * @param source - Pipeline and field used by the native pattern query
 * @param logger - Logger for query failures
 * @returns Pattern with confirmed values restored
 */
export async function resolvePatternTokens(
  logsService: Pick<AWSCloudWatchLogsQueryService, 'queryWithStatistics'>,
  logGroup: string,
  pattern: string,
  occurrenceWindows: ReadonlyArray<ReadonlyArray<AWSCloudWatchLogsTimeRange>>,
  source: PatternQuery,
  logger: Pick<GOLogger, 'warning'>,
): Promise<string> {
  const stable = new Map<number, string>();
  const discarded = new Set<number>();
  for (const windows of occurrenceWindows) {
    const resolution = buildPatternResolutionQuery(pattern, source, windows);
    if (resolution === null || discarded.size === resolution.tokenCount) return pattern;
    const range = toQueryRange(windows);
    let row: ReadonlyArray<GOLogsInsightsResultField> | undefined;
    try {
      const { rows } = await logsService.queryWithStatistics([logGroup], resolution.query, range);
      row = rows[0];
    } catch (error: unknown) {
      logger.warning(
        `Impossibile risolvere i token per l'occorrenza con finestre da ${range.start.toISOString()}: ${getErrorMessage(error)}`,
      );
      return pattern;
    }
    if (row === undefined) return pattern;

    for (let index = 0; index < resolution.tokenCount; index++) {
      if (discarded.has(index)) continue;
      const count = readRowField(row, `cd${index}`);
      const value = readRowField(row, `v${index}`);
      const previous = stable.get(index);
      if (Number(count) === 1 && value !== undefined && (previous === undefined || previous === value)) {
        stable.set(index, value);
      } else {
        stable.delete(index);
        discarded.add(index);
      }
    }
  }

  return replacePatternTokens(pattern, /<\*>/g, stable);
}

/**
 * Restores placeholder values in order without reinterpreting substituted text.
 * @param pattern - Original template
 * @param placeholders - Global regex that identifies placeholders
 * @param values - Stable values indexed by placeholder position
 * @returns Template with the supplied values restored
 */
export function replacePatternTokens(
  pattern: string,
  placeholders: RegExp,
  values: ReadonlyMap<number, string>,
): string {
  let index = 0;
  return pattern.replace(placeholders, (placeholder) => values.get(index++) ?? placeholder);
}

/**
 * Applies resolved patterns to OccurrenceQueryResult array immutably.
 */
export function applyPatternResolutions(
  results: ReadonlyArray<OccurrenceQueryResult>,
  resolutionMap: ReadonlyMap<string, string>,
): OccurrenceQueryResult[] {
  return results.map((res) => ({
    occurrence: res.occurrence,
    patterns: res.patterns.map((p) => {
      const resolved = resolutionMap.get(p.pattern);
      if (resolved !== undefined && resolved !== p.pattern) {
        return {
          ...p,
          pattern: resolved,
        };
      }
      return { ...p };
    }),
  }));
}
