import type { OccurrenceAnalysisWindow } from './OccurrenceAnalysisWindow.js';

/** Transition time, windows read and total analyzed duration of one occurrence. */
export interface OccurrenceAnalysis {
  readonly timestamp: string;
  readonly windows: ReadonlyArray<OccurrenceAnalysisWindow>;
  readonly durationSeconds: number;
}
