import * as ts from 'typescript';

import type { TextEdit } from '../types/TextEdit.js';

const UNUSED = new Set([6133, 6192, 6196, 6198]);
const MAX_PASSES = 5;

/**
 * Reads the string value of a property, inside the declaration of a constant when one is named.
 *
 * @param source - TypeScript source
 * @param property - Property name
 * @param scope - Name of the constant that holds the object, or `undefined` for the whole file
 * @returns The string, or `undefined` when the property is missing or not a string literal
 */
export function readStringProperty(source: string, property: string, scope?: string): string | undefined {
  const found = findProperty(parse(source), property, scope);
  return found !== undefined && ts.isStringLiteralLike(found.initializer) ? found.initializer.text : undefined;
}

/**
 * Replaces the value of a property, inside the declaration of a constant when one is named.
 *
 * @param source - TypeScript source
 * @param property - Property name
 * @param value - The new value as TypeScript text
 * @param scope - Name of the constant that holds the object
 * @returns The new source
 * @throws Error when the property is not there exactly once
 */
export function setProperty(source: string, property: string, value: string, scope?: string): string {
  const found = findProperty(parse(source), property, scope);
  if (found === undefined)
    throw new Error(`Property ${property}${scope === undefined ? '' : ` of ${scope}`} not found`);
  return splice(source, found.initializer.getStart(), found.initializer.getEnd(), value);
}

/**
 * Whether a property is there, inside the declaration of a constant when one is named.
 *
 * @param source - TypeScript source
 * @param property - Property name
 * @param scope - Name of the constant that holds the object
 * @returns True when the property is there exactly once at its outermost level
 */
export function hasProperty(source: string, property: string, scope?: string): boolean {
  return findProperty(parse(source), property, scope) !== undefined;
}

/**
 * The top-level constant a property refers to by name, when its value is one declared in the same file.
 *
 * @param source - TypeScript source
 * @param property - Property name
 * @param scope - Name of the constant that holds the object
 * @returns The constant name, or undefined
 */
export function propertyConstant(source: string, property: string, scope?: string): string | undefined {
  const file = parse(source);
  const initializer = findProperty(file, property, scope)?.initializer;
  if (initializer === undefined || !ts.isIdentifier(initializer)) return undefined;
  return constant(file, initializer.text) === undefined ? undefined : initializer.text;
}

/**
 * Removes a property, with its trailing comma.
 *
 * @param source - TypeScript source
 * @param property - Property name
 * @returns The new source; unchanged when the property is missing
 */
export function removeProperty(source: string, property: string): string {
  const found = findProperty(parse(source), property);
  if (found === undefined) return source;
  const end = source[found.getEnd()] === ',' ? found.getEnd() + 1 : found.getEnd();
  return splice(source, found.getFullStart(), end, '');
}

/**
 * Replaces the initializer of a top-level constant.
 *
 * @param source - TypeScript source
 * @param name - Constant name
 * @param value - The new value as TypeScript text
 * @returns The new source
 * @throws Error when the constant is missing
 */
export function setConstant(source: string, name: string, value: string): string {
  const declaration = constant(parse(source), name);
  if (declaration?.initializer === undefined) throw new Error(`Constant ${name} not found`);
  return splice(source, declaration.initializer.getStart(), declaration.initializer.getEnd(), value);
}

/**
 * Keeps only the shared entries of the `KNOWN_ERRORS` array: spreads and references to shared constants. The cases of
 * the donor (object literals and builder calls) go, then the declarations and imports left unused.
 *
 * @param source - The `knownErrors.ts` of the donor
 * @returns The new source and how many cases were removed
 * @throws Error when the file has no `KNOWN_ERRORS` array
 */
/**
 * The exported constants of a file.
 *
 * @param source - TypeScript source
 * @returns Their names
 */
export function exportedConstants(source: string): ReadonlyArray<string> {
  return parse(source).statements.flatMap((statement) =>
    ts.isVariableStatement(statement) && statement.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)
      ? statement.declarationList.declarations.flatMap((d) => (ts.isIdentifier(d.name) ? [d.name.text] : []))
      : [],
  );
}

/**
 * Removes a top-level constant with its documentation.
 *
 * @param source - TypeScript source
 * @param name - The constant
 * @returns The new source
 */
export function removeConstant(source: string, name: string): string {
  const file = parse(source);
  const statement = file.statements.find(
    (candidate) =>
      ts.isVariableStatement(candidate) &&
      candidate.declarationList.declarations.some((d) => ts.isIdentifier(d.name) && d.name.text === name),
  );
  if (statement === undefined) throw new Error(`Constant ${name} not found`);
  return splice(source, statement.getFullStart(), statement.getEnd(), '');
}

export function keepSharedKnownErrors(source: string): { readonly source: string; readonly removed: number } {
  const declaration = constant(parse(source), 'KNOWN_ERRORS');
  const array = declaration?.initializer;
  if (array === undefined || !ts.isArrayLiteralExpression(array))
    throw new Error('knownErrors.ts has no KNOWN_ERRORS array');
  const kept = array.elements.filter(
    (element) => ts.isSpreadElement(element) || ts.isIdentifier(element) || ts.isPropertyAccessExpression(element),
  );
  const text = kept.length === 0 ? '[]' : `[\n${kept.map((element) => `  ${element.getText()},`).join('\n')}\n]`;
  return {
    source: removeUnused(splice(source, array.getStart(), array.getEnd(), text)),
    removed: array.elements.length - kept.length,
  };
}

/**
 * Removes the imports and the top-level declarations TypeScript reports as unused, until none is left. An import that
 * still has used names keeps them.
 *
 * @param source - TypeScript source
 * @returns The source without them
 */
export function removeUnused(source: string): string {
  let current = source;
  for (let pass = 0; pass < MAX_PASSES; pass += 1) {
    const edits = unusedEdits(current, parse(current));
    if (edits.length === 0) return current;
    for (const edit of [...edits].sort((a, b) => b.start - a.start))
      current = splice(current, edit.start, edit.end, edit.text);
  }
  return current;
}

function unusedEdits(source: string, file: ts.SourceFile): ReadonlyArray<TextEdit> {
  const host: ts.LanguageServiceHost = {
    getCompilationSettings: () => ({ noUnusedLocals: true, noResolve: true, noLib: true }),
    getScriptFileNames: () => [file.fileName],
    getScriptVersion: () => '1',
    getScriptSnapshot: (name) => (name === file.fileName ? ts.ScriptSnapshot.fromString(source) : undefined),
    getCurrentDirectory: () => '/',
    getDefaultLibFileName: () => 'lib.d.ts',
    fileExists: (name) => name === file.fileName,
    readFile: (name) => (name === file.fileName ? source : undefined),
  };
  const positions = ts
    .createLanguageService(host)
    .getSemanticDiagnostics(file.fileName)
    .flatMap((diagnostic) => (UNUSED.has(diagnostic.code) && diagnostic.start !== undefined ? [diagnostic.start] : []));
  const isUnused = (node: ts.Node): boolean => positions.some((at) => at >= node.getStart() && at < node.getEnd());
  const edits: TextEdit[] = [];
  for (const statement of file.statements) {
    if (!isUnused(statement)) continue;
    if (ts.isVariableStatement(statement)) {
      if (!statement.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword)) {
        edits.push({ start: statement.getFullStart(), end: statement.getEnd(), text: '' });
      }
      continue;
    }
    if (!ts.isImportDeclaration(statement)) continue;
    const bindings = statement.importClause?.namedBindings;
    const names = bindings !== undefined && ts.isNamedImports(bindings) ? bindings.elements : undefined;
    const kept = names?.filter((element) => !isUnused(element)) ?? [];
    const whole = positions.includes(statement.getStart());
    if (whole || names === undefined || kept.length === 0 || statement.importClause?.name !== undefined) {
      edits.push({ start: statement.getFullStart(), end: statement.getEnd(), text: '' });
    } else if (kept.length < names.length && bindings !== undefined) {
      edits.push({
        start: bindings.getStart(),
        end: bindings.getEnd(),
        text: `{ ${kept.map((element) => element.getText()).join(', ')} }`,
      });
    }
  }
  return edits;
}

/** The property, at the outermost object level where the name occurs: a nested object may repeat it. */
function findProperty(file: ts.SourceFile, property: string, scope?: string): ts.PropertyAssignment | undefined {
  const root: ts.Node | undefined = scope === undefined ? file : constant(file, scope);
  if (root === undefined) return undefined;
  const matches: { readonly node: ts.PropertyAssignment; readonly depth: number }[] = [];
  const visit = (node: ts.Node, depth: number): void => {
    if (ts.isPropertyAssignment(node) && node.name.getText() === property) matches.push({ node, depth });
    const inner = ts.isObjectLiteralExpression(node) ? depth + 1 : depth;
    ts.forEachChild(node, (child) => visit(child, inner));
  };
  visit(root, 0);
  const outermost = Math.min(...matches.map(({ depth }) => depth));
  const found = matches.filter(({ depth }) => depth === outermost);
  return found.length === 1 ? found[0]?.node : undefined;
}

function constant(file: ts.SourceFile, name: string): ts.VariableDeclaration | undefined {
  for (const statement of file.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    const found = statement.declarationList.declarations.find((declaration) => declaration.name.getText() === name);
    if (found !== undefined) return found;
  }
  return undefined;
}

function parse(source: string): ts.SourceFile {
  return ts.createSourceFile('file.ts', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
}

function splice(source: string, start: number, end: number, replacement: string): string {
  return source.slice(0, start) + replacement + source.slice(end);
}
