import type { PatternQuery } from './PatternQuery.js';

/** Reusable log group and query, optionally selected by the alarm name. */
export interface QueryTemplate {
  readonly id: string;
  readonly description: string;
  readonly alarmNamePattern?: RegExp;
  readonly logGroup: string;
  readonly query: PatternQuery;
}
