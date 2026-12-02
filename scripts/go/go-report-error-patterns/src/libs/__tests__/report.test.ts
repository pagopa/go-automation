import type { GOScript } from '@go-automation/go-script';
import { GOJSONFileImporter, GOTextFileImporter } from '@pagopa/go-common/importers';
import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import type { GoReportErrorPatternsConfig } from '../../types/GoReportErrorPatternsConfig.js';
import type { DominantPatternReport } from '../../types/DominantPatternReport.js';
import type { PatternCoverageReport } from '../../types/PatternCoverageReport.js';
import type { TiedPatternCombinationsReport } from '../../types/TiedPatternCombinationsReport.js';
import { assertHtmlReportFileName, exportAllReports } from '../report.js';
import {
  DominantPatternReportModule,
  PatternCoverageReportModule,
  TiedPatternCombinationsReportModule,
} from '../reports/index.js';
import { withTemporaryCache } from './logFixtures.js';
import { sampleReports } from './reportFixtures.js';

/** Reads an exported report file holding exactly one report, failing when it is missing. */
async function readSingleReport<T>(inputPath: string): Promise<T> {
  const reports = await new GOJSONFileImporter<T[]>({ inputPath }).import();
  assert.ok(Array.isArray(reports));
  assert.strictEqual(reports.length, 1);
  const [report] = reports;
  assert.ok(report);
  return report;
}

function scriptWritingTo(
  directory: string,
  html: Pick<GoReportErrorPatternsConfig, 'reportHtmlEnabled' | 'reportHtmlFile'>,
): GOScript {
  return {
    paths: { getExecutionOutputFilePath: (fileName: string) => path.join(directory, fileName) },
    logger: { info: () => undefined },
    getConfiguration: async () => Promise.resolve({ configFile: 'config.json', ...html }),
  } as unknown as GOScript;
}

test('exportAllReports exports the three JSON reports and the HTML page to the execution output directory', async () => {
  await withTemporaryCache(async (tmpDir) => {
    const script = scriptWritingTo(tmpDir, { reportHtmlEnabled: true, reportHtmlFile: 'report.html' });
    const resultPaths = await exportAllReports(script, [sampleReports()]);

    const expectedDominantPath = path.join(tmpDir, DominantPatternReportModule.REPORT_FILENAME);
    const expectedCoveragePath = path.join(tmpDir, PatternCoverageReportModule.REPORT_FILENAME);
    const expectedTiedPath = path.join(tmpDir, TiedPatternCombinationsReportModule.REPORT_FILENAME);
    assert.deepStrictEqual(resultPaths, {
      dominantReportPath: expectedDominantPath,
      patternCoverageReportPath: expectedCoveragePath,
      tiedCombinationsReportPath: expectedTiedPath,
      htmlReportPath: path.join(tmpDir, 'report.html'),
    });

    const dominant = await readSingleReport<DominantPatternReport>(expectedDominantPath);
    assert.strictEqual(dominant.reportType, 'dominant-pattern');
    assert.strictEqual(dominant.dominantPatterns[0]?.pattern, 'Error: timeout');
    assert.equal('analysis' in dominant, false);

    const coverage = await readSingleReport<PatternCoverageReport>(expectedCoveragePath);
    assert.strictEqual(coverage.reportType, 'pattern-coverage');
    assert.strictEqual(coverage.patternCoverage[0]?.pattern, 'Error: timeout');

    const tied = await readSingleReport<TiedPatternCombinationsReport>(expectedTiedPath);
    assert.strictEqual(tied.reportType, 'tied-pattern-combinations');
    assert.strictEqual(tied.message, 'Nessuna occorrenza con pattern in pareggio rilevata.');
    assert.deepStrictEqual(tied.tiedCombinations, []);

    const page = await new GOTextFileImporter({ inputPath: path.join(tmpDir, 'report.html') }).import();
    assert.ok(page?.startsWith('<!DOCTYPE html>'));
  });
});

test('exportAllReports names the HTML page as configured or skips it when disabled', async () => {
  await withTemporaryCache(async (tmpDir) => {
    const renamed = await exportAllReports(
      scriptWritingTo(tmpDir, { reportHtmlEnabled: true, reportHtmlFile: 'analisi.html' }),
      [sampleReports()],
    );
    assert.strictEqual(renamed.htmlReportPath, path.join(tmpDir, 'analisi.html'));
    assert.ok(await new GOTextFileImporter({ inputPath: renamed.htmlReportPath }).import());
  });

  await withTemporaryCache(async (tmpDir) => {
    const disabled = await exportAllReports(
      scriptWritingTo(tmpDir, { reportHtmlEnabled: false, reportHtmlFile: 'report.html' }),
      [sampleReports()],
    );
    assert.strictEqual(disabled.htmlReportPath, undefined);
    const page = await new GOTextFileImporter({ inputPath: path.join(tmpDir, 'report.html'), optional: true }).import();
    assert.strictEqual(page, undefined);
    assert.ok(await new GOJSONFileImporter({ inputPath: disabled.dominantReportPath }).import());
  });
});

test('assertHtmlReportFileName accepts a plain file name and rejects directories or names the run already writes', () => {
  const reserved = ['report-dominant-pattern.json', 'execution.log'];
  assert.doesNotThrow(() => assertHtmlReportFileName('report.html', reserved));
  for (const name of ['', '.', '..', '../report.html', 'sub/report.html', '/tmp/report.html']) {
    assert.throws(() => assertHtmlReportFileName(name, reserved), /senza cartelle/, name);
  }
  for (const name of ['execution.log', 'Report-Dominant-Pattern.JSON']) {
    assert.throws(() => assertHtmlReportFileName(name, reserved), /già usato/, name);
  }
});
