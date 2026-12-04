import type {
  CodeLocation,
  KnownErrorField,
  KnownErrorSource,
  KnownErrorsReport,
  MarkdownLineFormatter,
  ProductReport,
} from '../types/index.js';

const SOURCE_LABELS: Readonly<Record<KnownErrorSource, string>> = {
  goRunbook: 'go-runbook',
  yaml: 'YAML',
  watchtower: 'Watchtower',
};

const FIELD_LABELS: Readonly<Record<KnownErrorField, string>> = {
  title: 'Titolo',
  description: 'Descrizione',
  resolution: 'Risoluzione',
};

const BRACKET_ENTITIES: Readonly<Record<string, string>> = {
  '[': '&#91;',
  ']': '&#93;',
  '(': '&#40;',
  ')': '&#41;',
};

/**
 * A text of a source as literal text: HTML and the Markdown syntax escaped, so a link or an image stays text. Brackets
 * and parentheses become entities, not `\[` and `\(`, which a viewer with math reads as the delimiters of a formula.
 */
function literal(text: string): string {
  return text
    .replace(/&/gu, '&amp;')
    .replace(/</gu, '&lt;')
    .replace(/>/gu, '&gt;')
    .replace(/[\\`*_!#|~$]/gu, '\\$&')
    .replace(/[[\]()]/gu, (bracket) => BRACKET_ENTITIES[bracket] ?? bracket);
}

/** A text of a source in a table cell: literal, with its line breaks as `<br>`. */
function cell(text: string): string {
  return literal(text).replace(/\s*\n\s*/gu, '<br>');
}

/** A code as a code span; a backtick, which a code of Watchtower could hold, would end the span. */
function code(text: string): string {
  return `\`${text.replace(/`/gu, "'")}\``;
}

/** A code as a code span in a table cell: GitHub splits the cells before reading the spans, so a pipe is escaped. */
function cellCode(text: string): string {
  return code(text).replace(/\|/gu, '\\|');
}

/** Names of a source, literal, separated by commas. */
function names(values: ReadonlyArray<string>): string {
  return values.map(literal).join(', ');
}

function list(title: string, lines: ReadonlyArray<string>): string[] {
  return lines.length === 0 ? [] : [`#### ${title} (${lines.length})`, '', ...lines.map((line) => `- ${line}`), ''];
}

/** A block of items, one per line, or the sentence that says there are none. */
function block<Item>(items: ReadonlyArray<Item>, empty: string, render: MarkdownLineFormatter<Item>): string[] {
  return [...(items.length === 0 ? [empty] : items.map(render)), ''];
}

function located(locations: ReadonlyArray<CodeLocation>): string[] {
  return locations.map((location) => `${code(location.code)} — ${literal(location.runbook)}`);
}

function productSection(report: ProductReport): string[] {
  const { totals } = report;
  return [
    `## ${report.product}`,
    '',
    '| go-runbook | YAML | Watchtower | In tutte e tre |',
    '| ---------- | ---- | ---------- | -------------- |',
    `| ${totals.goRunbook} | ${totals.yaml} | ${totals.watchtower} | ${totals.inAll} |`,
    '',
    '### Che cosa manca',
    '',
    ...list('Codici di go-runbook che mancano nel YAML del loro runbook', located(report.missingInYaml)),
    ...list('Codici di go-runbook che mancano in Watchtower', located(report.missingInWatchtower)),
    ...list('Runbook di go-runbook senza YAML', report.runbooksWithoutYaml.map(literal)),
    '### Che cosa c’è in più',
    '',
    ...list('Codici del YAML che go-runbook non ha (solo documentati)', located(report.extraInYaml)),
    ...list('YAML senza un runbook in go-runbook', report.yamlWithoutRunbook.map(literal)),
    ...list(
      'Codici di Watchtower nella forma di go-runbook che né go-runbook né i YAML hanno (probabili codici riscritti)',
      report.extraInWatchtower.map(code),
    ),
    `Errori noti di Watchtower con un codice \`V1-\`: ${report.v1Count}; contenitori «Da classificare»: ` +
      `${report.unclassifiedCount}.`,
    '',
    '### Che cosa differisce',
    '',
    ...(report.differences.length === 0 ? [] : ['| Codice | Campo | Valori |', '| ------ | ----- | ------ |']),
    ...block(report.differences, 'Nessuna differenza.', (difference) => {
      const texts = difference.values.map(
        ({ source, runbook, text }) =>
          `**${SOURCE_LABELS[source]}${runbook === undefined ? '' : ` (${literal(runbook)})`}:** ${text === '' ? '—' : cell(text)}`,
      );
      return `| ${cellCode(difference.code)} | ${FIELD_LABELS[difference.field]} | ${texts.join('<br>')} |`;
    }),
    '### I legami',
    '',
    ...block(report.linkIssues, 'Nessun legame mancante o in più.', (issue) =>
      [
        `- ${code(issue.code)}`,
        issue.missingAlarms.length > 0 ? `; non legato agli allarmi ${names(issue.missingAlarms)}` : '',
        issue.missingRunbooks.length > 0 ? `; non legato ai runbook ${names(issue.missingRunbooks)}` : '',
        issue.extraAlarms.length > 0 ? `; legato ad allarmi che il runbook non ha: ${names(issue.extraAlarms)}` : '',
      ].join(''),
    ),
    '### Errori di forma',
    '',
    ...block(report.formIssues, 'Nessun errore di forma.', (issue) =>
      [
        `- ${SOURCE_LABELS[issue.source]}`,
        issue.code === undefined ? '' : ` ${code(issue.code)}`,
        issue.runbook === undefined ? '' : ` (${literal(issue.runbook)})`,
        `: ${literal(issue.reason)}`,
      ].join(''),
    ),
  ];
}

/**
 * Writes the report in Markdown, in Italian: the totals, what is missing, what is more, what differs, the links and
 * the form errors of each product.
 *
 * @param report - The report
 * @returns The Markdown text
 */
export function renderMarkdown(report: KnownErrorsReport): string {
  return [
    '# Errori noti: go-runbook, YAML e Watchtower',
    '',
    `Generato il ${report.generatedAt}.`,
    '',
    ...report.products.flatMap(productSection),
  ].join('\n');
}
