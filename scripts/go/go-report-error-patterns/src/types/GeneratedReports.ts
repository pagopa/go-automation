import type { AlarmAnalysisSettings } from './AlarmAnalysisSettings.js';
import type { DominantPatternReport } from './DominantPatternReport.js';
import type { PatternCoverageReport } from './PatternCoverageReport.js';
import type { TiedPatternCombinationsReport } from './TiedPatternCombinationsReport.js';

/** The three reports of one alarm on one profile, with the settings the analysis ran with. */
export interface GeneratedReports {
  readonly dominantReport: DominantPatternReport;
  readonly patternCoverageReport: PatternCoverageReport;
  readonly tiedCombinationsReport: TiedPatternCombinationsReport;
  readonly analysis: AlarmAnalysisSettings;
}
