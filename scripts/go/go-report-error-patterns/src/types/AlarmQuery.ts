import type { PatternQuery } from './PatternQuery.js';

/** Query and log group selected for an alarm after variable substitution. */
export interface AlarmQuery {
  readonly logGroup: string;
  readonly query: PatternQuery;
  readonly templateId?: string;
  readonly variables: Readonly<Record<string, string>>;
}
