import type { RunbookDescriptor } from '@pagopa/go-runbook/toolkits/common';

import type {
  CatalogKnownError,
  CodeLocation,
  KnownErrorDifference,
  KnownErrorField,
  KnownErrorLinkIssue,
  KnownErrorsReport,
  KnownErrorValue,
  ProductReport,
  ProductSources,
  WatchtowerKnownError,
  WatchtowerSnapshot,
  YamlDeclaration,
  YamlRunbook,
} from '../types/index.js';

/** The form of a known-error code: `<PRODUCT>_<FAMILY>_<ACRONYM>_<ABBR>`. */
const CODE_FORMAT = /^[A-Z0-9]+_[A-Z0-9]+_[A-Z0-9]+_[A-Z0-9-]+$/u;

/** The longest code Watchtower accepts. */
const MAX_CODE_LENGTH = 100;

/** The acronym of a known error a family adds to several runbooks, the only code that repeats. */
const COMMON_ACRONYM = 'COMMON';

/** The prefix of the codes the import from Watchtower 1 gives. */
const V1_PREFIX = 'V1-';

/** The code of the «Da classificare» container of a product, from the import from Watchtower 1. */
const UNCLASSIFIED_CODE = 'V1-DA-CLASSIFICARE';

const FIELDS: ReadonlyArray<KnownErrorField> = ['title', 'description', 'resolution'];

function productOf(code: string): string {
  return code.split('_')[0] ?? code;
}

function isCommon(code: string): boolean {
  return code.split('_')[2] === COMMON_ACRONYM;
}

function formErrorOf(code: string): string | undefined {
  if (code.length > MAX_CODE_LENGTH) return `più lungo di ${MAX_CODE_LENGTH} caratteri`;
  return CODE_FORMAT.test(code) ? undefined : 'non è nella forma <PRODOTTO>_<FAMIGLIA>_<ACRONIMO>_<ABBREVIAZIONE>';
}

function normalized(text: string): string {
  return text.trim().replace(/\s+/gu, ' ');
}

function pushTo<Key, Value>(map: Map<Key, Value[]>, key: Key, value: Value): void {
  const values = map.get(key);
  if (values === undefined) map.set(key, [value]);
  else values.push(value);
}

/** Pairs each YAML runbook with its go-runbook runbook: the same key, or one of its alarm names. */
function pairsOf(
  descriptors: ReadonlyArray<RunbookDescriptor>,
  yamlRunbooks: ReadonlyArray<YamlRunbook>,
): ReadonlyMap<YamlRunbook, RunbookDescriptor> {
  const byKey = new Map(descriptors.map((descriptor) => [descriptor.key, descriptor]));
  const byAlarm = new Map(descriptors.flatMap((descriptor) => descriptor.alarmNames.map((name) => [name, descriptor])));
  const pairs = new Map<YamlRunbook, RunbookDescriptor>();
  for (const runbook of yamlRunbooks) {
    const paired = byKey.get(runbook.id) ?? runbook.alarmNames.map((name) => byAlarm.get(name)).find(Boolean);
    if (paired !== undefined) pairs.set(runbook, paired);
  }
  return pairs;
}

/** The values of a field of a known error, in the order of the sources. */
type FieldValues = Readonly<Record<KnownErrorField, KnownErrorValue[]>>;

/**
 * The values of the fields of a known error: go-runbook's, each YAML declaration's and Watchtower's. A field a
 * Watchtower known error does not fill counts as an empty text, so that a missing cause or resolution shows; one a YAML
 * runbook leaves out does not count, since the YAML may omit the title. The Watchtower resolution is the one with the
 * title of the known error; without a title, the one named as the Watchtower known error, or its only resolution.
 */
function valuesOf(
  catalog: CatalogKnownError | undefined,
  declarations: ReadonlyArray<YamlDeclaration>,
  watchtower: WatchtowerKnownError | undefined,
): FieldValues {
  const values: FieldValues = { title: [], description: [], resolution: [] };
  for (const field of FIELDS) {
    const goRunbook = catalog?.knownError[field];
    if (goRunbook !== undefined) values[field].push({ source: 'goRunbook', runbook: undefined, text: goRunbook });
    for (const { knownError, runbook } of declarations) {
      const text = knownError[field];
      if (text !== undefined) values[field].push({ source: 'yaml', runbook, text });
    }
  }
  if (watchtower !== undefined) {
    const title =
      catalog?.knownError.title ?? declarations.find(({ knownError }) => knownError.title)?.knownError.title;
    const { resolutions } = watchtower;
    const wanted = normalized(title ?? watchtower.name);
    const resolution =
      resolutions.find((candidate) => normalized(candidate.title) === wanted) ??
      (title === undefined && resolutions.length === 1 ? resolutions[0] : undefined);
    const texts: Readonly<Record<KnownErrorField, string | null | undefined>> = {
      title: watchtower.name,
      description: watchtower.cause,
      resolution: resolution?.instructions,
    };
    for (const field of FIELDS)
      values[field].push({ source: 'watchtower', runbook: undefined, text: texts[field] ?? '' });
  }
  return values;
}

function linkIssueOf(
  knownError: WatchtowerKnownError,
  runbooks: ReadonlyArray<RunbookDescriptor>,
  snapshot: WatchtowerSnapshot,
): KnownErrorLinkIssue | undefined {
  const productAlarms = snapshot.alarmNames.get(knownError.product) ?? new Set<string>();
  const productRunbooks = snapshot.runbookNames.get(knownError.product) ?? new Set<string>();
  const linkedAlarms = new Set(knownError.alarmNames);
  const linkedRunbooks = new Set(knownError.runbookNames);
  const runbookAlarms = new Set(runbooks.flatMap(({ alarmNames }) => alarmNames));
  const issue = {
    code: knownError.code,
    missingAlarms: [...runbookAlarms].filter((name) => productAlarms.has(name) && !linkedAlarms.has(name)),
    missingRunbooks: runbooks
      .map(({ key }) => key)
      .filter((key) => productRunbooks.has(key) && !linkedRunbooks.has(key)),
    extraAlarms: knownError.alarmNames.filter((name) => !runbookAlarms.has(name)),
  };
  const hasIssue = issue.missingAlarms.length + issue.missingRunbooks.length + issue.extraAlarms.length > 0;
  return hasIssue ? issue : undefined;
}

/**
 * Compares the known errors of go-runbook, of the YAML runbooks of go-runbooks and of Watchtower, product by product.
 * A YAML runbook pairs with the go-runbook runbook of the same key or of one of its alarm names; only paired runbooks
 * are compared code by code. The product of a go-runbook known error is that of its runbook; that of a YAML runbook is
 * its go-runbook runbook's, else its folder's, else the first segment of its first well-formed code; that of a
 * Watchtower known error the slug of its product. Complexity: O(N) over the known errors and the alarm names of the
 * three sources.
 *
 * @param descriptors - The runbooks of the go-runbook catalog
 * @param yamlRunbooks - The YAML runbooks of go-runbooks
 * @param snapshot - What was read of Watchtower
 * @param generatedAt - When the report is made, in ISO 8601
 * @returns The report, one section per product, in alphabetical order
 */
export function buildReport(
  descriptors: ReadonlyArray<RunbookDescriptor>,
  yamlRunbooks: ReadonlyArray<YamlRunbook>,
  snapshot: WatchtowerSnapshot,
  generatedAt: string,
): KnownErrorsReport {
  const sources = new Map<string, ProductSources>();
  const sourcesOf = (product: string): ProductSources => {
    let entry = sources.get(product);
    if (entry === undefined) {
      entry = {
        descriptors: [],
        goCodes: new Set(),
        yamlCodes: new Set(),
        unpairedYaml: [],
        watchtower: [],
        formIssues: [],
      };
      sources.set(product, entry);
    }
    return entry;
  };

  const catalog = new Map<string, CatalogKnownError>();
  for (const descriptor of descriptors) {
    const { descriptors: productDescriptors, goCodes } = sourcesOf(descriptor.product);
    productDescriptors.push(descriptor);
    for (const knownError of descriptor.knownErrors) {
      goCodes.add(knownError.code);
      const entry = catalog.get(knownError.code);
      if (entry === undefined) catalog.set(knownError.code, { knownError, runbooks: [descriptor] });
      else entry.runbooks.push(descriptor);
    }
  }

  const pairs = pairsOf(descriptors, yamlRunbooks);
  const yamlOf = new Map<string, YamlRunbook[]>();
  for (const [runbook, descriptor] of pairs) pushTo(yamlOf, descriptor.key, runbook);
  const yaml = new Map<string, YamlDeclaration[]>();
  for (const runbook of yamlRunbooks) {
    const unpairedAlarm = !pairs.has(runbook) && runbook.isAlarm;
    // A runbook that is not of an alarm and lists no known errors, as a procedure, has nothing to compare.
    if (!unpairedAlarm && runbook.knownErrors.length === 0 && !runbook.hasSharedReferences) continue;
    const wellFormed = runbook.knownErrors.find(({ code }) => formErrorOf(code) === undefined);
    const product =
      pairs.get(runbook)?.product ??
      runbook.folderProduct ??
      (wellFormed === undefined ? '' : productOf(wellFormed.code));
    const { formIssues, yamlCodes, unpairedYaml } = sourcesOf(product);
    if (!pairs.has(runbook)) unpairedYaml.push(runbook.id);
    if (runbook.hasSharedReferences) {
      const reason = 'elenca errori noti con riferimenti comuni, che il resoconto non legge';
      formIssues.push({ source: 'yaml', code: undefined, runbook: runbook.id, reason });
    }
    for (const knownError of runbook.knownErrors) {
      const { code } = knownError;
      const error = formErrorOf(code);
      if (error !== undefined) formIssues.push({ source: 'yaml', code, runbook: runbook.id, reason: error });
      const declarations = yaml.get(code) ?? [];
      const [first] = declarations;
      if (first !== undefined && (!isCommon(code) || declarations.some((other) => other.runbook === runbook.id))) {
        formIssues.push({ source: 'yaml', code, runbook: runbook.id, reason: `ripetuto, anche in ${first.runbook}` });
      }
      pushTo(yaml, code, { knownError, runbook: runbook.id, product });
      yamlCodes.add(code);
    }
  }

  const watchtower = new Map<string, WatchtowerKnownError>();
  for (const knownError of snapshot.knownErrors) {
    const { code, product } = knownError;
    const { formIssues, watchtower: productErrors } = sourcesOf(product);
    productErrors.push(knownError);
    const error = code.startsWith(V1_PREFIX) ? undefined : formErrorOf(code);
    if (error !== undefined) formIssues.push({ source: 'watchtower', code, runbook: undefined, reason: error });
    const first = watchtower.get(code);
    if (first === undefined) watchtower.set(code, knownError);
    else if (!code.startsWith(V1_PREFIX)) {
      formIssues.push({
        source: 'watchtower',
        code,
        runbook: undefined,
        reason: `ripetuto, anche in ${first.product}`,
      });
    }
  }

  const productReport = ([product, source]: readonly [string, ProductSources]): ProductReport => {
    const missingInYaml: CodeLocation[] = [];
    for (const descriptor of source.descriptors) {
      for (const runbook of yamlOf.get(descriptor.key) ?? []) {
        const codes = new Set(runbook.knownErrors.map(({ code }) => code));
        for (const { code } of descriptor.knownErrors) {
          if (!codes.has(code)) missingInYaml.push({ code, runbook: runbook.id });
        }
      }
    }
    const productWatchtower = new Map<string, WatchtowerKnownError>();
    for (const knownError of source.watchtower) {
      if (!productWatchtower.has(knownError.code)) productWatchtower.set(knownError.code, knownError);
    }
    const runbooksOf = (code: string): ReadonlyArray<RunbookDescriptor> =>
      (catalog.get(code)?.runbooks ?? []).filter((runbook) => runbook.product === product);
    const declarationsOf = (code: string): ReadonlyArray<YamlDeclaration> =>
      (yaml.get(code) ?? []).filter((declaration) => declaration.product === product);
    const differences: KnownErrorDifference[] = [];
    for (const code of new Set([...source.goCodes, ...source.yamlCodes])) {
      const goRunbook = source.goCodes.has(code) ? catalog.get(code) : undefined;
      const values = valuesOf(goRunbook, declarationsOf(code), productWatchtower.get(code));
      for (const field of FIELDS) {
        const texts = new Set(values[field].map(({ text }) => normalized(text)));
        if (texts.size > 1) differences.push({ code, field, values: values[field] });
      }
    }
    const goCodes = [...source.goCodes];
    const firstRunbook = (code: string): string => runbooksOf(code)[0]?.key ?? declarationsOf(code)[0]?.runbook ?? '';
    return {
      product,
      totals: {
        goRunbook: goCodes.length,
        yaml: source.yamlCodes.size,
        watchtower: source.watchtower.length,
        inAll: goCodes.filter((code) => source.yamlCodes.has(code) && productWatchtower.has(code)).length,
      },
      missingInYaml,
      missingInWatchtower: goCodes
        .filter((code) => !productWatchtower.has(code))
        .map((code) => ({ code, runbook: firstRunbook(code) })),
      runbooksWithoutYaml: source.descriptors.filter(({ key }) => !yamlOf.has(key)).map(({ key }) => key),
      yamlWithoutRunbook: source.unpairedYaml,
      extraInYaml: [...source.yamlCodes]
        .filter((code) => !source.goCodes.has(code))
        .map((code) => ({ code, runbook: firstRunbook(code) })),
      extraInWatchtower: source.watchtower
        .map(({ code }) => code)
        .filter((code) => formErrorOf(code) === undefined && !source.goCodes.has(code) && !source.yamlCodes.has(code)),
      v1Count: source.watchtower.filter(({ code }) => code.startsWith(V1_PREFIX) && code !== UNCLASSIFIED_CODE).length,
      unclassifiedCount: source.watchtower.filter(({ code }) => code === UNCLASSIFIED_CODE).length,
      differences,
      linkIssues: source.watchtower
        .filter(({ archived, code }) => !archived && source.goCodes.has(code))
        .map((knownError) => linkIssueOf(knownError, runbooksOf(knownError.code), snapshot))
        .filter((issue) => issue !== undefined),
      formIssues: source.formIssues,
    };
  };
  const products = [...sources].sort(([left], [right]) => left.localeCompare(right));
  return { schemaVersion: 1, generatedAt, products: products.map(productReport) };
}
