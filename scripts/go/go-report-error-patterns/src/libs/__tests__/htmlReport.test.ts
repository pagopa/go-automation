import assert from 'node:assert/strict';
import test from 'node:test';
import type { GeneratedReports } from '../../types/GeneratedReports.js';
import { renderHtmlReport } from '../reports/htmlReport.js';
import { sampleReports } from './reportFixtures.js';

const context = {
  generatedAt: new Date('2026-12-01T16:50:00Z'),
  scriptName: 'Go Report Error Patterns',
  scriptVersion: '1.0.0',
};

function render(sections: ReadonlyArray<GeneratedReports>): string {
  return renderHtmlReport(sections, context);
}

function withPatterns(patterns: ReadonlyArray<string>, tied = false): GeneratedReports {
  const base = sampleReports();
  return {
    ...base,
    dominantReport: {
      ...base.dominantReport,
      dominantPatterns: patterns.map((pattern) => ({ pattern, count: 1, percentage: 33.333, hasTies: tied })),
    },
    patternCoverageReport: {
      ...base.patternCoverageReport,
      patternCoverage: patterns.map((pattern) => ({ pattern, count: 1, percentage: 33.333 })),
    },
    tiedCombinationsReport: {
      ...base.tiedCombinationsReport,
      message: null,
      tiedCombinations: tied ? [{ patterns, count: 2, percentage: 66.667 }] : [],
    },
  };
}

test('escapes every value from the reports and contains no script element', () => {
  const page = render([withPatterns(['<script>alert("x")</script> & \'quoted\''])]);
  assert.ok(page.startsWith('<!DOCTYPE html>'));
  assert.ok(page.includes('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#039;quoted&#039;'));
  assert.equal(/<script/i.test(page), false);
});

test('highlights the Drain and CloudWatch placeholders and nothing else', () => {
  const page = render([withPatterns(['user <*> id <UUID> code <HEX> <b>'])]);
  const marks = [...page.matchAll(/<mark class="ph">(.*?)<\/mark>/g)].map((match) => match[1]);
  assert.deepEqual(marks.slice(0, 3), ['&lt;*&gt;', '&lt;UUID&gt;', '&lt;HEX&gt;']);
  assert.equal(marks.length % 3, 0);
  assert.ok(page.includes(' &lt;b&gt;</code>'));
});

test('adds an index linking every section only when there are several', () => {
  assert.equal(render([sampleReports()]).includes('class="card index"'), false);
  const page = render([sampleReports('first-alarm'), sampleReports('second-alarm', 'other-profile')]);
  assert.ok(page.includes('href="#sezione-1"') && page.includes('href="#sezione-2"'));
  assert.ok(page.includes('second-alarm <span class="chip">other-profile</span></a>'));
  assert.ok(page.includes('id="sezione-1"') && page.includes('id="sezione-2"'));
  assert.ok(page.includes('2 allarmi') && page.includes('2 profili') && page.includes('2 occorrenze'));
});

test('shows the whole leading pattern in the index, with placeholders highlighted', () => {
  const page = render([withPatterns(['timeout <*> on host']), sampleReports('second-alarm', 'other-profile')]);
  assert.ok(page.includes('Dominante: <code class="pattern">timeout <mark class="ph">&lt;*&gt;</mark> on host</code>'));
});

test('shows a message instead of the tables for an alarm without occurrences', () => {
  const base = sampleReports();
  const empty: GeneratedReports = {
    ...base,
    dominantReport: {
      ...base.dominantReport,
      totalOccurrences: 0,
      occurrencesWithPatterns: 0,
      dominantPatterns: [],
      occurrences: [],
    },
  };
  const page = render([empty]);
  assert.ok(page.includes("Nessuna transizione da OK ad ALARM nell'intervallo."));
  assert.equal(page.includes('<table'), false);
  assert.equal(page.includes('data-report="occurrences"'), false);
  assert.ok(page.includes('data-value="0"') && page.includes('0 s'));
});

test('lists the occurrences once per section after the three reports, with the total analyzed duration', () => {
  const page = render([sampleReports('first-alarm'), sampleReports('second-alarm', 'other-profile')]);
  assert.equal(page.match(/data-report="occurrences"/g)?.length, 2);
  const section = page.slice(page.indexOf('id="sezione-1"'), page.indexOf('id="sezione-2"'));
  assert.ok(section.indexOf('data-report="tied-pattern-combinations"') < section.indexOf('data-report="occurrences"'));
  assert.ok(section.includes('<tr data-duration="600">'));
  assert.ok(section.includes('<li>2026-11-22 10:00:00 UTC → 2026-11-22 10:05:00 UTC</li>'));
  assert.ok(section.includes('<li>2026-11-22 10:10:00 UTC → 2026-11-22 10:15:00 UTC</li>'));
  assert.match(
    section,
    /<div class="kpi" data-value="600">\s*<div class="value">10 min<\/div>\s*<div class="label">Durata analizzata/,
  );
});

test('marks tied dominant patterns and lists the combinations, or shows the report message without ties', () => {
  const tied = render([withPatterns(['error a', 'error b'], true)]);
  assert.ok(tied.includes('class="tie"'));
  assert.ok(tied.includes('vedi il report C'));
  assert.ok(tied.includes('<ul class="combo">'));
  assert.ok(tied.includes('data-percentage="66.667"') && tied.includes('66.67%'));

  const untied = render([sampleReports()]);
  assert.equal(untied.includes('class="tie"'), false);
  assert.ok(untied.includes('Nessuna occorrenza con pattern in pareggio rilevata.'));
});

test('shows the analysis settings for a query template and for a manual query', () => {
  const manual = render([sampleReports()]);
  assert.ok(manual.includes('2026-11-21 00:00:00 UTC → 2026-11-23 17:00:59 UTC'));
  assert.ok(
    manual.includes('Drain (analisi locale)') && manual.includes('Query manuale') && manual.includes('/logs/test'),
  );
  assert.ok(manual.includes('<pre class="query">filter @message like /ERROR/\n| fields @message</pre>'));
  assert.ok(manual.includes('Campo del pattern: <code>@message</code>'));

  const base = sampleReports();
  const templated = render([
    {
      ...base,
      analysis: {
        ...base.analysis,
        patternEngine: 'cloudwatch',
        alarmQuery: { ...base.analysis.alarmQuery, templateId: 'interop-apigw', variables: { apigwId: 'api-1' } },
      },
    },
  ]);
  assert.ok(templated.includes('CloudWatch (comando pattern)'));
  assert.ok(templated.includes('Modello di query: interop-apigw (apigwId=api-1)'));
  assert.equal(templated.includes('class="query"'), false);
});

test('formats percentages with two decimals and keeps the raw values in data attributes', () => {
  const page = render([withPatterns(['error a'])]);
  assert.ok(page.includes('33.33%'));
  assert.ok(page.includes('data-percentage="33.333"') && page.includes('data-count="1"'));
  assert.ok(page.includes('style="width: 33.333%"'));
});
