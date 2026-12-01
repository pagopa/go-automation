import { HEX_MASK, TemplateMiner, TemplateMinerConfig, UUID_MASK } from '@agentix-e/drain-ts';
import { escapeLogsInsightsRegexLiteral } from '@pagopa/go-aws/cloudwatch-logs/insights';
import type { AlarmLogRow } from '../types/AlarmLogRow.js';
import type { OccurrenceRowSource } from '../types/OccurrenceRowSource.js';
import type { OccurrenceQueryResult } from '../types/PatternTypes.js';
import { replacePatternTokens } from './pattern-analyzer.js';

type PatternResolutionHandler = (template: string, resolved: string) => void;

const MASKS = [UUID_MASK, HEX_MASK];
const DRAIN_PLACEHOLDER = /(?<!\S)<\*>(?!\S)|<UUID>|<HEX>/g;
// The pinned presets capture the value and its zero-width boundaries. The
// template regex needs a single group for the entire preset.
const MASK_CAPTURES = new Map(
  MASKS.map(({ maskName, regexPattern }) => [`<${maskName}>`, `(${regexPattern.replace(/\((?!\?)/g, '(?:')})`]),
);

/**
 * Compiles the final template into a regex that captures each whole token or typed mask.
 * @param template - Final text mined by Drain
 * @returns Anchored regex and the number of capture groups
 */
export function buildTemplateRegex(template: string): { readonly regex: RegExp; readonly tokenCount: number } {
  const text = template.trim();
  const parts = ['^\\s*'];
  let offset = 0;
  let tokenCount = 0;
  for (const match of text.matchAll(DRAIN_PLACEHOLDER)) {
    parts.push(escapeTemplateLiteral(text.slice(offset, match.index)), MASK_CAPTURES.get(match[0]) ?? '(\\S+)');
    offset = match.index + match[0].length;
    tokenCount++;
  }
  parts.push(escapeTemplateLiteral(text.slice(offset)), '\\s*$');
  return { regex: new RegExp(parts.join('')), tokenCount };
}

/**
 * Orders the rows of one occurrence for training: timestamp, original text, then record pointer.
 * @param left - First row
 * @param right - Second row
 * @returns Negative, zero or positive, as expected by `Array.prototype.sort`
 */
export function compareLogRows(left: AlarmLogRow, right: AlarmLogRow): number {
  return compareTrainingOrder(left, 0, right, 0);
}

/**
 * Follows one cluster during a read of its rows: the captures equal in every row and the distinct events seen.
 */
export class StableTokenTracker {
  readonly tokenCount: number;
  private readonly regex: RegExp;
  private values: Map<number, string> | undefined;
  private matchesEveryRow = true;
  private firstPointer: string | undefined;
  private distinctEvents = false;

  constructor(private readonly template: string) {
    const { regex, tokenCount } = buildTemplateRegex(template);
    this.regex = regex;
    this.tokenCount = tokenCount;
  }

  /**
   * Records one row of the cluster.
   * @param row - Original row assigned to the cluster
   */
  public add(row: AlarmLogRow): void {
    if (row.pointer !== undefined && row.pointer !== '') {
      this.firstPointer ??= row.pointer;
      this.distinctEvents ||= row.pointer !== this.firstPointer;
    }
    if (!this.matchesEveryRow) return;
    const groups = this.regex.exec(row.text);
    if (groups === null) {
      this.matchesEveryRow = false;
    } else if (this.values === undefined) {
      this.values = new Map(groups.slice(1, this.tokenCount + 1).map((value, index) => [index, value]));
    } else {
      for (const [index, value] of this.values) {
        if (groups[index + 1] !== value) this.values.delete(index);
      }
    }
  }

  /**
   * Values equal in every row recorded so far.
   * @returns Stable values by capture position; empty if a row did not match the template
   */
  public stableTokens(): ReadonlyMap<number, string> {
    return this.matchesEveryRow && this.values !== undefined ? this.values : new Map();
  }

  /**
   * Restores the stable values once at least two distinct events support them.
   * @returns Template with the confirmed values restored
   */
  public resolve(): string {
    if (!this.distinctEvents) return this.template;
    return replacePatternTokens(this.template, DRAIN_PLACEHOLDER, this.stableTokens());
  }
}

/**
 * Trains one Drain model on every occurrence and builds the per-occurrence reports' pattern inputs.
 * Each source must yield its rows in the order of {@link compareLogRows}; the sources are merged while
 * reading, so only the model, the counts and one cluster ID per row stay in memory.
 * @param sources - Rows of each occurrence, in query order
 * @param resolveStaticTokens - Whether to read the rows a second time and restore confirmed values
 * @param onResolution - Optional notification of a restored template
 * @returns Occurrence results ordered by the input occurrences and cluster ID
 */
export async function buildDrainPatterns(
  sources: ReadonlyArray<OccurrenceRowSource>,
  resolveStaticTokens: boolean,
  onResolution?: PatternResolutionHandler,
): Promise<ReadonlyArray<OccurrenceQueryResult>> {
  const miner = new TemplateMiner({
    config: TemplateMinerConfig.from({
      depth: 4,
      simTh: 0.4,
      maxChildren: 100,
      parametrizeNumericTokens: true,
      maskingInstructions: MASKS,
    }),
  });
  const clusterIds = sources.map((): number[] => []);
  const clusters = new Map<number, { template: string; counts: Map<number, number> }>();
  for await (const { index, row } of mergeSources(sources)) {
    const { clusterId, templateMined } = miner.addLogMessage(row.text);
    clusterIds[index]?.push(clusterId);
    let cluster = clusters.get(clusterId);
    if (cluster === undefined) {
      cluster = { template: templateMined, counts: new Map() };
      clusters.set(clusterId, cluster);
    }
    cluster.template = templateMined;
    cluster.counts.set(index, (cluster.counts.get(index) ?? 0) + 1);
  }

  const resolved: ReadonlyMap<number, string> = resolveStaticTokens
    ? await resolveTemplates(sources, clusterIds, clusters)
    : new Map();
  // Drain allocates increasing cluster IDs. Updating an existing map entry
  // leaves its position fixed even as the template is generalized.
  const patterns = [...clusters].map(([clusterId, { template, counts }]) => {
    const pattern = resolved.get(clusterId) ?? template;
    if (pattern !== template) onResolution?.(template, pattern);
    return { pattern, counts };
  });
  return sources.map(({ occurrence }, index) => {
    const total = clusterIds[index]?.length ?? 0;
    return {
      occurrence,
      patterns: patterns.flatMap(({ pattern, counts }) => {
        const sampleCount = counts.get(index);
        return sampleCount === undefined ? [] : [{ pattern, sampleCount, ratio: sampleCount / total }];
      }),
    };
  });
}

async function* mergeSources(
  sources: ReadonlyArray<OccurrenceRowSource>,
): AsyncGenerator<{ readonly index: number; readonly row: AlarmLogRow }> {
  // Rows never precede their query start, which Logs Insights receives floored to the second, so a source is
  // opened only once the merge reaches that start and dropped when it ends: the open streams are those of
  // overlapping windows, not one per occurrence.
  const pending = sources
    .map((source, index) => ({
      index,
      start: Math.floor(source.occurrence.queryStartTime.getTime() / 1000) * 1000,
      source,
    }))
    .toSorted((left, right) => left.start - right.start || left.index - right.index);
  const opened: AsyncIterator<AlarmLogRow>[] = [];
  const heads: { readonly index: number; readonly iterator: AsyncIterator<AlarmLogRow>; row: AlarmLogRow }[] = [];
  let next = 0;
  try {
    for (;;) {
      let first = heads[0];
      for (const head of heads) {
        if (first !== undefined && compareTrainingOrder(head.row, head.index, first.row, first.index) < 0) first = head;
      }
      for (let candidate = pending[next]; candidate !== undefined; candidate = pending[next]) {
        if (first !== undefined && candidate.start > first.row.timestamp) break;
        next++;
        const iterator = candidate.source.rows()[Symbol.asyncIterator]();
        opened.push(iterator);
        const row = await nextRow(iterator);
        if (row === undefined) continue;
        const head = { index: candidate.index, iterator, row };
        heads.push(head);
        if (first === undefined || compareTrainingOrder(row, head.index, first.row, first.index) < 0) first = head;
      }
      if (first === undefined) return;
      yield { index: first.index, row: first.row };
      const row = await nextRow(first.iterator);
      if (row === undefined) heads.splice(heads.indexOf(first), 1);
      else first.row = row;
    }
  } finally {
    await Promise.all(opened.map(async (iterator) => iterator.return?.()));
  }
}

async function nextRow(iterator: AsyncIterator<AlarmLogRow>): Promise<AlarmLogRow | undefined> {
  const result = await iterator.next();
  return result.done === true ? undefined : result.value;
}

async function resolveTemplates(
  sources: ReadonlyArray<OccurrenceRowSource>,
  clusterIds: ReadonlyArray<ReadonlyArray<number>>,
  clusters: ReadonlyMap<number, { readonly template: string }>,
): Promise<ReadonlyMap<number, string>> {
  const trackers = new Map<number, StableTokenTracker>();
  for (const [clusterId, { template }] of clusters) {
    const tracker = new StableTokenTracker(template);
    if (tracker.tokenCount > 0) trackers.set(clusterId, tracker);
  }
  if (trackers.size > 0) {
    for (const [index, source] of sources.entries()) {
      const ids = clusterIds[index] ?? [];
      let position = 0;
      for await (const row of source.rows()) {
        const clusterId = ids[position++];
        if (clusterId !== undefined) trackers.get(clusterId)?.add(row);
      }
    }
  }
  return new Map([...trackers].map(([clusterId, tracker]) => [clusterId, tracker.resolve()]));
}

function compareTrainingOrder(left: AlarmLogRow, leftIndex: number, right: AlarmLogRow, rightIndex: number): number {
  return (
    left.timestamp - right.timestamp ||
    compareText(left.text, right.text) ||
    leftIndex - rightIndex ||
    compareText(left.pointer ?? '', right.pointer ?? '')
  );
}

function escapeTemplateLiteral(literal: string): string {
  return literal.split(/\s+/).map(escapeLogsInsightsRegexLiteral).join('\\s+');
}

function compareText(left: string, right: string): number {
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
}
