import * as path from 'node:path';
import type { GOScript } from '@go-automation/go-script';
import { GOHTMLFileExporter, GOJSONFileExporter } from '@pagopa/go-common/exporters';
import { scriptMetadata } from '../config.js';
import type { AlarmAnalysisSettings } from '../types/AlarmAnalysisSettings.js';
import type { ExportedReportPaths } from '../types/ExportedReportPaths.js';
import type { GeneratedReports } from '../types/GeneratedReports.js';
import type { GoReportErrorPatternsConfig } from '../types/GoReportErrorPatternsConfig.js';
import type { OccurrenceQueryResult } from '../types/PatternTypes.js';
import { renderHtmlReport } from './reports/htmlReport.js';
import { buildOccurrenceAnalyses, printOccurrences } from './reports/occurrenceAnalysis.js';
import {
  DominantPatternReportModule,
  PatternCoverageReportModule,
  TiedPatternCombinationsReportModule,
} from './reports/index.js';

/**
 * Builds all 3 report types for a given alarm analysis result.
 * @param profile - AWS profile the alarm was analyzed on
 * @param alarmName - Alarm name
 * @param occurrenceResults - Patterns found in each occurrence
 * @param analysis - Settings the analysis ran with, shown in the HTML report
 * @returns The three reports with the analysis settings
 */
export function buildAllReports(
  profile: string,
  alarmName: string,
  occurrenceResults: ReadonlyArray<OccurrenceQueryResult>,
  analysis: AlarmAnalysisSettings,
): GeneratedReports {
  const occurrences = buildOccurrenceAnalyses(occurrenceResults);
  return {
    dominantReport: DominantPatternReportModule.buildReport(profile, alarmName, occurrenceResults, occurrences),
    patternCoverageReport: PatternCoverageReportModule.buildReport(profile, alarmName, occurrenceResults, occurrences),
    tiedCombinationsReport: TiedPatternCombinationsReportModule.buildReport(
      profile,
      alarmName,
      occurrenceResults,
      occurrences,
    ),
    analysis,
  };
}

/**
 * Prints all 3 reports to the logger via their respective modules, then the occurrences table.
 */
export function printAllReports(script: GOScript, reports: GeneratedReports): void {
  DominantPatternReportModule.printReport(script, reports.dominantReport);
  PatternCoverageReportModule.printReport(script, reports.patternCoverageReport);
  TiedPatternCombinationsReportModule.printReport(script, reports.tiedCombinationsReport);
  printOccurrences(script, reports.dominantReport.occurrences);
}

/**
 * Exports a single report file to the script execution output directory using GOJSONFileExporter.
 */
async function exportReportFile<T>(script: GOScript, fileName: string, data: T): Promise<string> {
  const outputPath = script.paths.getExecutionOutputFilePath(fileName);
  await new GOJSONFileExporter({ outputPath, pretty: true, indent: 2 }).export(data);
  script.logger.info(`Report JSON salvato in: ${outputPath}`);
  return outputPath;
}

/**
 * Checks that the HTML report file name is a plain file name that does not replace the JSON reports or the log of
 * the run. Names are compared case-insensitively, as on the default macOS and Windows file systems.
 * @param fileName - Configured HTML report file name
 * @param reservedNames - File names the run already writes in its output directory
 * @throws Error when the name contains directories or matches a reserved name
 */
export function assertHtmlReportFileName(fileName: string, reservedNames: ReadonlyArray<string>): void {
  if (fileName === '' || fileName === '.' || fileName === '..' || path.basename(fileName) !== fileName) {
    throw new Error(`--report-html-file deve essere un nome di file senza cartelle: "${fileName}".`);
  }
  const lowerName = fileName.toLowerCase();
  if (reservedNames.some((name) => name.toLowerCase() === lowerName)) {
    throw new Error(`--report-html-file non può essere "${fileName}": il nome è già usato dall'esecuzione.`);
  }
}

/**
 * Validates the HTML report options before the analysis starts, so a wrong file name fails fast.
 * @param script - Script providing paths and configuration
 */
export async function validateHtmlReportOptions(script: GOScript): Promise<void> {
  const { reportHtmlEnabled, reportHtmlFile } = await script.getConfiguration<GoReportErrorPatternsConfig>();
  if (!reportHtmlEnabled) return;
  assertHtmlReportFileName(reportHtmlFile, [
    DominantPatternReportModule.REPORT_FILENAME,
    PatternCoverageReportModule.REPORT_FILENAME,
    TiedPatternCombinationsReportModule.REPORT_FILENAME,
    path.basename(script.paths.getExecutionLogFilePath()),
  ]);
}

/**
 * Exports the three reports of every analysis to their JSON files and, unless disabled, the HTML report.
 * @param script - Script providing paths, configuration and logging
 * @param reports - Reports of each alarm and profile, in run order
 * @returns Paths of the written files
 */
export async function exportAllReports(
  script: GOScript,
  reports: ReadonlyArray<GeneratedReports>,
): Promise<ExportedReportPaths> {
  const { reportHtmlEnabled, reportHtmlFile } = await script.getConfiguration<GoReportErrorPatternsConfig>();
  const paths: ExportedReportPaths = {
    dominantReportPath: await exportReportFile(
      script,
      DominantPatternReportModule.REPORT_FILENAME,
      reports.map((report) => report.dominantReport),
    ),
    patternCoverageReportPath: await exportReportFile(
      script,
      PatternCoverageReportModule.REPORT_FILENAME,
      reports.map((report) => report.patternCoverageReport),
    ),
    tiedCombinationsReportPath: await exportReportFile(
      script,
      TiedPatternCombinationsReportModule.REPORT_FILENAME,
      reports.map((report) => report.tiedCombinationsReport),
    ),
  };
  if (!reportHtmlEnabled) return paths;

  const htmlReportPath = script.paths.getExecutionOutputFilePath(reportHtmlFile);
  const page = renderHtmlReport(reports, {
    generatedAt: new Date(),
    scriptName: scriptMetadata.name,
    scriptVersion: scriptMetadata.version,
  });
  await new GOHTMLFileExporter({ outputPath: htmlReportPath }).export(page);
  script.logger.info(`Report HTML salvato in: ${htmlReportPath}`);
  return { ...paths, htmlReportPath };
}
