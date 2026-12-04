/** Files written at the end of a run. */
export interface ExportedReportPaths {
  readonly dominantReportPath: string;
  readonly patternCoverageReportPath: string;
  readonly tiedCombinationsReportPath: string;
  readonly htmlReportPath?: string;
}
