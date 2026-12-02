import { formatDuration } from '@pagopa/go-common/dates';
import { html, rawHtml, type GOHTMLFragment, type GOHTMLValue } from '@pagopa/go-common/utils';
import type { AlarmQuery } from '../../types/AlarmQuery.js';
import type { GeneratedReports } from '../../types/GeneratedReports.js';
import type { HtmlReportContext } from '../../types/HtmlReportContext.js';
import type { PatternEngine } from '../../types/PatternEngine.js';
import { describeAlarmQuery } from '../query-templates.js';
import { totalDurationSeconds } from './occurrenceAnalysis.js';

const PLACEHOLDER = /<\*>|<UUID>|<HEX>/g;
const TITLE = 'Pattern di errore degli allarmi';
const ENGINE_LABELS: Readonly<Record<PatternEngine, string>> = {
  drain: 'Drain (analisi locale)',
  cloudwatch: 'CloudWatch (comando pattern)',
};

const STYLE = `
:root {
  color-scheme: light dark;
  --bg: #f6f7f9; --surface: #ffffff; --text: #1d2330; --muted: #5d6676; --border: #dfe3ea;
  --accent: #0b63ce; --accent-soft: #e3eefc; --bar: #4c8ee6; --bar-track: #e9edf3;
  --warn: #a35a00; --warn-soft: #fff1dc; --ph: #7a3ec2; --ph-soft: #f1e8fc; --code: #f1f3f6;
}
@media (prefers-color-scheme: dark) {
  :root {
    --bg: #12151b; --surface: #1a1f27; --text: #e4e8ef; --muted: #9aa3b2; --border: #2c3340;
    --accent: #6aa8ff; --accent-soft: #1f3150; --bar: #4f8fe0; --bar-track: #262d39;
    --warn: #f0b35a; --warn-soft: #3a2c17; --ph: #c9a3ff; --ph-soft: #2f2342; --code: #222833;
  }
}
* { box-sizing: border-box; }
body {
  margin: 0; background: var(--bg); color: var(--text);
  font: 15px/1.5 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
}
.page { max-width: 1180px; margin: 0 auto; padding: 32px 24px 48px; }
h1 { font-size: 26px; margin: 0 0 6px; }
h2 { font-size: 20px; margin: 0; overflow-wrap: anywhere; }
h3 { font-size: 16px; margin: 0 0 10px; display: flex; align-items: center; gap: 8px; }
.meta, .muted { color: var(--muted); }
.meta { margin: 0; }
.card {
  background: var(--surface); border: 1px solid var(--border); border-radius: 10px;
  padding: 20px 22px; margin-top: 22px;
}
.index ol { margin: 8px 0 0; padding-left: 22px; }
.index li { margin: 6px 0; }
.index a { color: var(--accent); font-weight: 600; text-decoration: none; overflow-wrap: anywhere; }
.index a:hover { text-decoration: underline; }
.index .top { display: block; color: var(--muted); font-size: 13px; }
.chip {
  display: inline-block; padding: 1px 8px; border-radius: 999px;
  background: var(--accent-soft); color: var(--accent); font-size: 13px; font-weight: 600;
}
.context { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 8px 20px; margin: 14px 0 0; }
.context div { min-width: 0; }
.context dt { color: var(--muted); font-size: 12px; text-transform: uppercase; letter-spacing: .04em; }
.context dd { margin: 2px 0 0; overflow-wrap: anywhere; }
.kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 12px; margin: 18px 0 4px; }
.kpi { border: 1px solid var(--border); border-radius: 8px; padding: 10px 14px; }
.kpi .value { font-size: 24px; font-weight: 700; }
.kpi .label { color: var(--muted); font-size: 13px; }
.kpi.warn { background: var(--warn-soft); border-color: transparent; }
.kpi.warn .value { color: var(--warn); }
.report { margin-top: 24px; }
.tag {
  display: inline-grid; place-items: center; width: 24px; height: 24px; border-radius: 6px;
  background: var(--accent); color: var(--surface); font-size: 13px;
}
details.method { margin: 0 0 12px; color: var(--muted); font-size: 14px; }
details.method summary { cursor: pointer; }
details.method p { margin: 6px 0 0; max-width: 90ch; }
.table-wrap { overflow-x: auto; }
table { width: 100%; border-collapse: collapse; }
th, td { padding: 9px 10px; border-bottom: 1px solid var(--border); text-align: left; vertical-align: top; }
th { color: var(--muted); font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: .04em; }
td.rank, td.num { white-space: nowrap; font-variant-numeric: tabular-nums; }
td.num { text-align: right; }
th.num { text-align: right; }
td.pct { width: 220px; min-width: 180px; }
code.pattern, pre.query {
  display: block; padding: 6px 8px; border-radius: 6px; background: var(--code);
  font: 13px/1.45 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  white-space: pre-wrap; overflow-wrap: anywhere;
}
pre.query { margin: 6px 0 4px; }
mark.ph { background: var(--ph-soft); color: var(--ph); border-radius: 4px; padding: 0 2px; font-weight: 600; }
.tie { color: var(--warn); font-weight: 700; margin-left: 4px; }
ul.combo, ul.windows { margin: 0; padding: 0; list-style: none; display: grid; gap: 6px; }
ul.windows { font-variant-numeric: tabular-nums; white-space: nowrap; }
.bar { position: relative; height: 22px; border-radius: 6px; background: var(--bar-track); overflow: hidden; }
.bar-fill { position: absolute; inset: 0 auto 0 0; background: var(--bar); }
.bar-label {
  position: relative; display: block; padding: 0 8px; line-height: 22px; font-size: 13px; font-weight: 600;
  font-variant-numeric: tabular-nums;
}
.note { color: var(--muted); font-size: 13px; margin: 8px 0 0; }
.empty { color: var(--muted); font-style: italic; margin: 8px 0 0; }
footer { margin-top: 28px; color: var(--muted); font-size: 13px; text-align: center; }
@media print {
  :root { color-scheme: light; }
  body { background: #fff; color: #000; }
  .card { border-color: #bbb; break-inside: avoid-page; }
  .bar { border: 1px solid #999; background: #fff; }
  .bar-fill { background: #bbb; }
}
`;

/**
 * Renders the HTML page of a run: an index when there are several sections, then one section per alarm and
 * profile with the analysis settings, the indicators, the three reports and the occurrences.
 * Every value from the reports is escaped by the `html` template; placeholders in patterns are highlighted.
 * @param sections - Reports of each alarm and profile, in run order
 * @param context - Generation time and script metadata
 * @returns The complete HTML document
 */
export function renderHtmlReport(sections: ReadonlyArray<GeneratedReports>, context: HtmlReportContext): string {
  const alarms = new Set(sections.map(({ dominantReport }) => dominantReport.alarmName)).size;
  const profiles = new Set(sections.map(({ dominantReport }) => dominantReport.profile)).size;
  const occurrences = sections.reduce((sum, { dominantReport }) => sum + dominantReport.totalOccurrences, 0);
  return html`<!DOCTYPE html>
    <html lang="it">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>${TITLE}</title>
        ${rawHtml(`<style>${STYLE}</style>`)}
      </head>
      <body>
        <div class="page">
          <header>
            <h1>${TITLE}</h1>
            <p class="meta">
              Generato il ${formatUtc(context.generatedAt)} · ${plural(alarms, 'allarme', 'allarmi')} ·
              ${plural(profiles, 'profilo', 'profili')} · ${plural(occurrences, 'occorrenza', 'occorrenze')}
            </p>
          </header>
          ${sections.length > 1 && renderIndex(sections)}
          <main>${sections.map((section, index) => renderSection(section, index))}</main>
          <footer>${context.scriptName} ${context.scriptVersion}</footer>
        </div>
      </body>
    </html>`.html;
}

function renderIndex(sections: ReadonlyArray<GeneratedReports>): GOHTMLFragment {
  const items = sections.map(({ dominantReport }, index) => {
    const top = dominantReport.dominantPatterns[0]?.pattern;
    return html`<li>
      <a href="#${sectionId(index)}">${dominantReport.alarmName} <span class="chip">${dominantReport.profile}</span></a>
      <span class="muted">· ${plural(dominantReport.totalOccurrences, 'occorrenza', 'occorrenze')}</span>
      ${top !== undefined && html`<span class="top">Dominante: ${renderPattern(top)}</span>`}
    </li>`;
  });
  return html`<nav class="card index" aria-label="Indice">
    <h2>Indice</h2>
    <ol>
      ${items}
    </ol>
  </nav>`;
}

function renderSection(section: GeneratedReports, index: number): GOHTMLFragment {
  const { dominantReport, tiedCombinationsReport, analysis } = section;
  const tied = tiedCombinationsReport.tiedCombinations.reduce((sum, { count }) => sum + count, 0);
  const reports =
    dominantReport.totalOccurrences === 0
      ? html`<p class="empty">Nessuna transizione da OK ad ALARM nell'intervallo.</p>`
      : [renderDominant(section), renderCoverage(section), renderTies(section), renderOccurrences(section)];
  const durationSeconds = totalDurationSeconds(dominantReport.occurrences);
  return html`<section
    class="card alarm"
    id="${sectionId(index)}"
    data-alarm="${dominantReport.alarmName}"
    data-profile="${dominantReport.profile}"
  >
    <header>
      <h2>${dominantReport.alarmName}</h2>
      <p class="meta">Profilo <span class="chip">${dominantReport.profile}</span></p>
      <dl class="context">
        <div>
          <dt>Intervallo storico</dt>
          <dd>${formatUtc(analysis.timeRange.start)} → ${formatUtc(analysis.timeRange.end)}</dd>
        </div>
        <div>
          <dt>Motore</dt>
          <dd>${ENGINE_LABELS[analysis.patternEngine]}</dd>
        </div>
        <div>
          <dt>Query</dt>
          <dd>${describeAlarmQuery(analysis.alarmQuery)}${renderManualQuery(analysis.alarmQuery)}</dd>
        </div>
        <div>
          <dt>Log group</dt>
          <dd><code>${analysis.alarmQuery.logGroup}</code></dd>
        </div>
      </dl>
    </header>
    <div class="kpis">
      ${renderKpi(dominantReport.totalOccurrences, 'Occorrenze')}
      ${renderKpi(dominantReport.occurrencesWithPatterns, 'Con pattern')}
      ${renderKpi(dominantReport.occurrencesWithoutPatterns, 'Senza pattern')}
      ${renderKpi(tied, 'In pareggio', tied > 0)}
      ${renderKpi(formatDuration(durationSeconds * 1000, 'it'), 'Durata analizzata', false, durationSeconds)}
    </div>
    ${reports}
  </section>`;
}

function renderDominant({ dominantReport }: GeneratedReports): GOHTMLFragment {
  const rows = dominantReport.dominantPatterns.map(
    (item, index) =>
      html`<tr data-count="${item.count}" data-percentage="${item.percentage}">
        <td class="rank">${index + 1}</td>
        <td>
          ${renderPattern(item.pattern)}${item.hasTies && html`<span class="tie" title="Scelto in pareggio">*</span>`}
        </td>
        <td class="num">${item.count}</td>
        <td class="pct">${renderBar(item.percentage)}</td>
      </tr>`,
  );
  const body =
    rows.length === 0
      ? html`<p class="empty">Nessun pattern individuato nei log delle finestre analizzate.</p>`
      : renderTable(['#', 'Pattern', 'Volte dominante', '% su occorrenze'], rows);
  return renderReport('A', 'Pattern dominante', 'dominant-pattern', dominantReport.description, [
    body,
    dominantReport.dominantPatterns.some(({ hasTies }) => hasTies) &&
      html`<p class="note">* scelto in presenza di pareggio: vedi il report C.</p>`,
  ]);
}

function renderCoverage({ patternCoverageReport }: GeneratedReports): GOHTMLFragment {
  const rows = patternCoverageReport.patternCoverage.map(
    (item, index) =>
      html`<tr data-count="${item.count}" data-percentage="${item.percentage}">
        <td class="rank">${index + 1}</td>
        <td>${renderPattern(item.pattern)}</td>
        <td class="num">${item.count}</td>
        <td class="pct">${renderBar(item.percentage)}</td>
      </tr>`,
  );
  const body =
    rows.length === 0
      ? html`<p class="empty">Nessun pattern individuato nei log delle finestre analizzate.</p>`
      : renderTable(['#', 'Pattern', 'Occorrenze con presenza', '% su occorrenze'], rows);
  return renderReport('B', 'Copertura dei pattern', 'pattern-coverage', patternCoverageReport.description, body);
}

function renderTies({ tiedCombinationsReport }: GeneratedReports): GOHTMLFragment {
  const rows = tiedCombinationsReport.tiedCombinations.map(
    (item, index) =>
      html`<tr data-count="${item.count}" data-percentage="${item.percentage}">
        <td class="rank">${index + 1}</td>
        <td>
          <ul class="combo">
            ${item.patterns.map((pattern) => html`<li>${renderPattern(pattern)}</li>`)}
          </ul>
        </td>
        <td class="num">${item.count}</td>
        <td class="pct">${renderBar(item.percentage)}</td>
      </tr>`,
  );
  const body =
    rows.length === 0
      ? html`<p class="empty">
          ${tiedCombinationsReport.message ?? 'Nessuna occorrenza con pattern in pareggio rilevata.'}
        </p>`
      : renderTable(['#', 'Pattern in pareggio', 'Occorrenze', '% su occorrenze'], rows);
  return renderReport(
    'C',
    'Combinazioni in pareggio',
    'tied-pattern-combinations',
    tiedCombinationsReport.description,
    body,
  );
}

function renderOccurrences({ dominantReport }: GeneratedReports): GOHTMLFragment {
  const rows = dominantReport.occurrences.map(
    (item, index) =>
      html`<tr data-duration="${item.durationSeconds}">
        <td class="rank">${index + 1}</td>
        <td class="rank">${formatUtc(new Date(item.timestamp))}</td>
        <td>
          <ul class="windows">
            ${item.windows.map(
              ({ start, end }) => html`<li>${formatUtc(new Date(start))} → ${formatUtc(new Date(end))}</li>`,
            )}
          </ul>
        </td>
        <td class="num">${formatDuration(item.durationSeconds * 1000, 'it')}</td>
      </tr>`,
  );
  return html`<section class="report" data-report="occurrences">
    <h3>Occorrenze</h3>
    ${renderTable(['#', 'Transizione', 'Finestre lette', 'Durata'], rows, 3)}
  </section>`;
}

function renderReport(
  tag: string,
  title: string,
  type: string,
  description: string,
  body: GOHTMLValue,
): GOHTMLFragment {
  return html`<section class="report" data-report="${type}">
    <h3><span class="tag">${tag}</span> ${title}</h3>
    <details class="method">
      <summary>Metodologia</summary>
      <p>${description}</p>
    </details>
    ${body}
  </section>`;
}

function renderTable(
  headers: ReadonlyArray<string>,
  rows: ReadonlyArray<GOHTMLFragment>,
  numericColumn = 2,
): GOHTMLFragment {
  // The numeric column, by default the third with the counts, is aligned to the right like its cells.
  const cells = headers.map((header, index) =>
    index === numericColumn ? html`<th class="num">${header}</th>` : html`<th>${header}</th>`,
  );
  return html`<div class="table-wrap">
    <table>
      <thead>
        <tr>
          ${cells}
        </tr>
      </thead>
      <tbody>
        ${rows}
      </tbody>
    </table>
  </div>`;
}

function renderKpi(value: number | string, label: string, warn = false, dataValue = value): GOHTMLFragment {
  return html`<div class="kpi${warn ? ' warn' : ''}" data-value="${dataValue}">
    <div class="value">${value}</div>
    <div class="label">${label}</div>
  </div>`;
}

function renderBar(percentage: number): GOHTMLFragment {
  const width = Math.min(Math.max(percentage, 0), 100);
  return html`<div class="bar" data-value="${percentage}">
    <span class="bar-fill" style="width: ${width}%"></span>
    <span class="bar-label">${percentage.toFixed(2)}%</span>
  </div>`;
}

function renderManualQuery({ templateId, query }: AlarmQuery): GOHTMLValue {
  return (
    templateId === undefined &&
    html`<pre class="query">${query.lines.join('\n| ')}</pre>
      <span class="muted">Campo del pattern: <code>${query.patternField}</code></span>`
  );
}

function renderPattern(pattern: string): GOHTMLFragment {
  const parts: GOHTMLValue[] = [];
  let offset = 0;
  for (const match of pattern.matchAll(PLACEHOLDER)) {
    parts.push(pattern.slice(offset, match.index), html`<mark class="ph">${match[0]}</mark>`);
    offset = match.index + match[0].length;
  }
  parts.push(pattern.slice(offset));
  return html`<code class="pattern">${parts}</code>`;
}

function sectionId(index: number): string {
  return `sezione-${index + 1}`;
}

function formatUtc(date: Date): string {
  return `${date.toISOString().slice(0, 19).replace('T', ' ')} UTC`;
}

function plural(count: number, singular: string, pluralForm: string): string {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}
