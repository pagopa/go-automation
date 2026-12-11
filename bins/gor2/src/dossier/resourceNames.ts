const LOG_GROUP_ARN = /arn:aws:logs:[\w-]*:\d*:log-group:([^\s:"'`,)]+)/g;
const AWS_LOG_GROUP = /\/aws\/[\w.-]+\/[\w./-]+/g;
const EXECUTION_LOG_GROUP = /API-Gateway-Execution-Logs_\w+\/[\w-]+/g;
const NAMED_LOG_GROUP = /\b\w+-[\w-]*LogGroup[\w-]*\b/g;
const LAMBDA_IN_LOG_GROUP = /^\/aws\/lambda\/([\w-]+)$/;
const LAMBDA_NAME = /\b[a-z][\w-]*-[\w-]*Lambda\b|\b[a-z][\w-]*-lambda\b/g;
const MIN_KEBAB_LAMBDA_SEGMENTS = 5;

/**
 * The canonical name of a log group: an ARN becomes its name, a trailing `:*` is dropped.
 *
 * @param value - A log group name or ARN
 * @returns The name
 */
export function canonicalLogGroup(value: string): string {
  const arn = /^arn:aws:logs:[\w-]*:\d*:log-group:(.+?)(?::\*)?$/.exec(value.trim());
  return arn?.[1] ?? value.trim();
}

/**
 * Finds the log group and Lambda names written in free text (page paragraphs, table cells, source files).
 *
 * @param texts - The texts to scan
 * @returns Sorted, unique names
 */
export function resourceNamesIn(texts: Iterable<string>): { readonly logGroups: string[]; readonly lambdas: string[] } {
  const logGroups = new Set<string>();
  const lambdas = new Set<string>();
  for (const text of texts) {
    for (const match of text.matchAll(LOG_GROUP_ARN))
      if (match[1] !== undefined) logGroups.add(canonicalLogGroup(match[1]));
    for (const pattern of [AWS_LOG_GROUP, EXECUTION_LOG_GROUP, NAMED_LOG_GROUP]) {
      for (const match of text.matchAll(pattern)) logGroups.add(match[0].replace(/[.,;:]+$/, ''));
    }
    for (const match of text.matchAll(LAMBDA_NAME)) {
      // A kebab-case `…-lambda` is a function name only when long enough: short ones are step and query ids.
      if (match[0].endsWith('Lambda') || match[0].split('-').length >= MIN_KEBAB_LAMBDA_SEGMENTS) lambdas.add(match[0]);
    }
  }
  for (const group of logGroups) {
    const lambda = LAMBDA_IN_LOG_GROUP.exec(group)?.[1];
    if (lambda !== undefined) lambdas.add(lambda);
  }
  return { logGroups: [...logGroups].sort(), lambdas: [...lambdas].sort() };
}
