import type { AlarmAnalysisConfig } from './AlarmAnalysisConfig.js';

/** Settings an analysis ran with, shown in the HTML report. */
export type AlarmAnalysisSettings = Pick<AlarmAnalysisConfig, 'alarmQuery' | 'patternEngine' | 'timeRange'>;
