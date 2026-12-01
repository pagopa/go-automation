import type { GOScript } from '@go-automation/go-script';
import { GOJSONFileImporter } from '@pagopa/go-common/importers';
import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { exportAllReports } from '../report.js';
import {
  DominantPatternReportModule,
  PatternCoverageReportModule,
  TiedPatternCombinationsReportModule,
} from '../reports/index.js';
import type {
  DominantPatternReport,
  PatternCoverageReport,
  TiedPatternCombinationsReport,
} from '../../types/PatternTypes.js';
import { withTemporaryCache } from './logFixtures.js';

/** Reads an exported report file holding exactly one report, failing when it is missing. */
async function readSingleReport<T>(inputPath: string): Promise<T> {
  const reports = await new GOJSONFileImporter<T[]>({ inputPath }).import();
  assert.ok(Array.isArray(reports));
  assert.strictEqual(reports.length, 1);
  const [report] = reports;
  assert.ok(report);
  return report;
}

test('exportAllReports exports all three reports to execution output directory', async () => {
  await withTemporaryCache(async (tmpDir) => {
    const mockScript = {
      paths: {
        getExecutionOutputFilePath(fileName: string) {
          return path.join(tmpDir, fileName);
        },
      },
      logger: {
        info(_msg: string) {
          // no-op
        },
      },
    } as unknown as GOScript;

    const mockDominantReports: DominantPatternReport[] = [
      {
        reportType: 'dominant-pattern',
        description: DominantPatternReportModule.REPORT_DESCRIPTION,
        profile: 'test-profile',
        alarmName: 'test-alarm',
        totalOccurrences: 1,
        occurrencesWithPatterns: 1,
        occurrencesWithoutPatterns: 0,
        dominantPatterns: [
          {
            pattern: 'Error: timeout',
            count: 1,
            percentage: 100,
            hasTies: false,
          },
        ],
      },
    ];

    const mockCoverageReports: PatternCoverageReport[] = [
      {
        reportType: 'pattern-coverage',
        description: PatternCoverageReportModule.REPORT_DESCRIPTION,
        profile: 'test-profile',
        alarmName: 'test-alarm',
        totalOccurrences: 1,
        occurrencesWithPatterns: 1,
        occurrencesWithoutPatterns: 0,
        patternCoverage: [
          {
            pattern: 'Error: timeout',
            count: 1,
            percentage: 100,
          },
        ],
      },
    ];

    const mockTiedReports: TiedPatternCombinationsReport[] = [
      {
        reportType: 'tied-pattern-combinations',
        description: TiedPatternCombinationsReportModule.REPORT_DESCRIPTION,
        profile: 'test-profile',
        alarmName: 'test-alarm',
        totalOccurrences: 1,
        message: 'Nessuna occorrenza con pattern in pareggio rilevata.',
        tiedCombinations: [],
      },
    ];

    const resultPaths = await exportAllReports(mockScript, {
      dominantReports: mockDominantReports,
      patternCoverageReports: mockCoverageReports,
      tiedCombinationsReports: mockTiedReports,
    });

    const expectedDominantPath = path.join(tmpDir, DominantPatternReportModule.REPORT_FILENAME);
    const expectedCoveragePath = path.join(tmpDir, PatternCoverageReportModule.REPORT_FILENAME);
    const expectedTiedPath = path.join(tmpDir, TiedPatternCombinationsReportModule.REPORT_FILENAME);

    assert.strictEqual(resultPaths.dominantReportPath, expectedDominantPath);
    assert.strictEqual(resultPaths.patternCoverageReportPath, expectedCoveragePath);
    assert.strictEqual(resultPaths.tiedCombinationsReportPath, expectedTiedPath);

    const dominant = await readSingleReport<DominantPatternReport>(expectedDominantPath);
    assert.strictEqual(dominant.reportType, 'dominant-pattern');
    assert.strictEqual(dominant.dominantPatterns[0]?.pattern, 'Error: timeout');

    const coverage = await readSingleReport<PatternCoverageReport>(expectedCoveragePath);
    assert.strictEqual(coverage.reportType, 'pattern-coverage');
    assert.strictEqual(coverage.patternCoverage[0]?.pattern, 'Error: timeout');

    const tied = await readSingleReport<TiedPatternCombinationsReport>(expectedTiedPath);
    assert.strictEqual(tied.reportType, 'tied-pattern-combinations');
    assert.strictEqual(tied.message, 'Nessuna occorrenza con pattern in pareggio rilevata.');
    assert.deepStrictEqual(tied.tiedCombinations, []);
  });
});
