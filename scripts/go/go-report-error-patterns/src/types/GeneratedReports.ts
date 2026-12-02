import type { AlarmAnalysisSettings } from './AlarmAnalysisSettings.js';
import type { DominantPatternReport, PatternCoverageReport, TiedPatternCombinationsReport } from './PatternTypes.js';

/** The three reports of one alarm on one profile, with the settings the analysis ran with. */
export interface GeneratedReports {
  readonly dominantReport: DominantPatternReport;
  readonly patternCoverageReport: PatternCoverageReport;
  readonly tiedCombinationsReport: TiedPatternCombinationsReport;
  readonly analysis: AlarmAnalysisSettings;
}
