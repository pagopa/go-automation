import type { GeneratedReports } from '../../types/GeneratedReports.js';
import {
  DominantPatternReportModule,
  PatternCoverageReportModule,
  TiedPatternCombinationsReportModule,
} from '../reports/index.js';

/** Returns the reports of one alarm on one profile, with one dominant pattern and no ties. */
export function sampleReports(alarmName = 'test-alarm', profile = 'test-profile'): GeneratedReports {
  const occurrences = [
    {
      timestamp: '2026-11-22T10:15:00.000Z',
      windows: [
        { start: '2026-11-22T10:00:00.000Z', end: '2026-11-22T10:05:00.000Z' },
        { start: '2026-11-22T10:10:00.000Z', end: '2026-11-22T10:15:00.000Z' },
      ],
      durationSeconds: 600,
    },
  ];
  return {
    dominantReport: {
      reportType: 'dominant-pattern',
      description: DominantPatternReportModule.REPORT_DESCRIPTION,
      profile,
      alarmName,
      totalOccurrences: 1,
      occurrencesWithPatterns: 1,
      occurrencesWithoutPatterns: 0,
      dominantPatterns: [{ pattern: 'Error: timeout', count: 1, percentage: 100, hasTies: false }],
      occurrences,
    },
    patternCoverageReport: {
      reportType: 'pattern-coverage',
      description: PatternCoverageReportModule.REPORT_DESCRIPTION,
      profile,
      alarmName,
      totalOccurrences: 1,
      occurrencesWithPatterns: 1,
      occurrencesWithoutPatterns: 0,
      patternCoverage: [{ pattern: 'Error: timeout', count: 1, percentage: 100 }],
      occurrences,
    },
    tiedCombinationsReport: {
      reportType: 'tied-pattern-combinations',
      description: TiedPatternCombinationsReportModule.REPORT_DESCRIPTION,
      profile,
      alarmName,
      totalOccurrences: 1,
      message: 'Nessuna occorrenza con pattern in pareggio rilevata.',
      tiedCombinations: [],
      occurrences,
    },
    analysis: {
      alarmQuery: {
        logGroup: '/logs/test',
        query: { lines: ['filter @message like /ERROR/', 'fields @message'], patternField: '@message' },
        variables: {},
      },
      patternEngine: 'drain',
      timeRange: { start: new Date('2026-11-21T00:00:00Z'), end: new Date('2026-11-23T17:00:59Z') },
    },
  };
}
