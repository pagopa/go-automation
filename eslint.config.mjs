/**
 * ESLint Configuration for GO Automation Monorepo
 * Based on Google TypeScript Style Guide (ts.dev/style)
 * ESLint 9 Flat Config
 */

import eslint from '@eslint/js';
import tseslint from 'typescript-eslint';
import globals from 'globals';
import eslintPluginSecurity from 'eslint-plugin-security';
import eslintConfigPrettier from 'eslint-config-prettier/flat';
import sonarjs from 'eslint-plugin-sonarjs';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Custom plugin: enforces that main.ts only contains the main() function.
 * All helper functions, display logic, and utilities should live in libs/.
 */
const goAutomationPlugin = {
  meta: { name: 'go-automation' },
  rules: {
    'no-extra-functions-in-main': {
      meta: {
        type: 'suggestion',
        docs: {
          description:
            'Disallow function declarations other than main() in main.ts. ' +
            'Helper functions should be moved to dedicated files under libs/.',
        },
        messages: {
          moveToLibs:
            'Move "{{ name }}" to a dedicated file under libs/. ' + 'main.ts should only contain the main() function.',
        },
        schema: [],
      },
      create(context) {
        return {
          // function foo() / export function foo() / export async function foo()
          FunctionDeclaration(node) {
            if (node.id != null && node.id.name !== 'main') {
              context.report({
                node: node.id,
                messageId: 'moveToLibs',
                data: { name: node.id.name },
              });
            }
          },
          // const foo = () => {} / export const foo = async () => {}
          VariableDeclarator(node) {
            if (
              node.init != null &&
              (node.init.type === 'ArrowFunctionExpression' || node.init.type === 'FunctionExpression') &&
              (node.parent.parent.type === 'Program' || node.parent.parent.type === 'ExportNamedDeclaration') &&
              node.id.type === 'Identifier'
            ) {
              context.report({
                node: node.id,
                messageId: 'moveToLibs',
                data: { name: node.id.name },
              });
            }
          },
        };
      },
    },
    'lambda-requires-handler-export': {
      meta: {
        type: 'problem',
        docs: {
          description: 'Require Lambda modules to export a symbol named handler.',
        },
        messages: {
          missingHandler: 'Lambda modules must export a symbol named "handler".',
        },
        schema: [],
      },
      create(context) {
        let hasHandlerExport = false;

        function markIfHandler(node) {
          if (node.type === 'Identifier' && node.name === 'handler') {
            hasHandlerExport = true;
          }
        }

        return {
          ExportNamedDeclaration(node) {
            if (node.declaration?.type === 'VariableDeclaration') {
              for (const declaration of node.declaration.declarations) {
                if (declaration.id.type === 'Identifier' && declaration.id.name === 'handler') {
                  hasHandlerExport = true;
                }
              }
            }

            if (node.declaration?.type === 'FunctionDeclaration' && node.declaration.id != null) {
              markIfHandler(node.declaration.id);
            }

            for (const specifier of node.specifiers) {
              if (specifier.exported.type === 'Identifier') {
                markIfHandler(specifier.exported);
              }
            }
          },
          'Program:exit'(node) {
            if (!hasHandlerExport) {
              context.report({
                node,
                messageId: 'missingHandler',
              });
            }
          },
        };
      },
    },
  },
};

const sharedRestrictedSyntaxRules = [
  {
    selector: "TSIndexedAccessType[indexType.type='TSLiteralType']",
    message:
      "Avoid literal lookup types like Foo['bar']. Prefer a named alias or a dedicated exported type. Generic indexed access types such as T[K] or T[keyof T] are allowed.",
  },
  {
    // Interface/type-literal properties are represented as TSPropertySignature.
    // We match TSFunctionType anywhere inside the type annotation subtree so that
    // parenthesized and union-wrapped inline function types are also rejected.
    selector: 'TSPropertySignature > TSTypeAnnotation TSFunctionType',
    message: 'Use a named type alias for function-typed properties instead of an inline function type.',
  },
  {
    // Class fields are represented as PropertyDefinition, not TSPropertySignature.
    // This closes the gap that previously allowed inline callback types inside classes.
    selector: 'PropertyDefinition > TSTypeAnnotation TSFunctionType',
    message: 'Use a named type alias for function-typed properties instead of an inline function type.',
  },
  {
    // Function, method, arrow-function, and TS function-type parameters can also
    // hide inline callback types such as `processor: (message: Message) => Result`.
    selector:
      ':matches(FunctionDeclaration, FunctionExpression, ArrowFunctionExpression, TSFunctionType) > Identifier.params > TSTypeAnnotation TSFunctionType',
    message: 'Use a named type alias for function-typed parameters instead of an inline function type.',
  },
  {
    // Defaulted parameters are represented as AssignmentPattern nodes whose
    // actual type annotation lives on the left-side identifier.
    selector:
      ':matches(FunctionDeclaration, FunctionExpression, ArrowFunctionExpression, TSFunctionType) > AssignmentPattern.params > Identifier.left > TSTypeAnnotation TSFunctionType',
    message: 'Use a named type alias for function-typed parameters instead of an inline function type.',
  },
  {
    // This also covers TS function-type aliases that return another function,
    // for example `type F = () => (value: string) => number`.
    selector:
      ':matches(FunctionDeclaration, FunctionExpression, ArrowFunctionExpression, TSFunctionType) > TSTypeAnnotation.returnType TSFunctionType',
    message: 'Use a named type alias for function return types instead of an inline function type.',
  },
  {
    selector:
      "TSTypeAliasDeclaration[typeAnnotation.type='TSFunctionType']:not([id.name=/.*(?:Handler|Validator|Transformer|Mapper|Predicate|Formatter|Stringifier|Hook|Fn)$/])",
    message:
      'Function type aliases must end with a semantic suffix like Handler, Validator, Transformer, Mapper, Predicate, Formatter, Stringifier, Hook, or Fn.',
  },
  {
    selector: 'ForInStatement',
    message: 'Use for...of, Object.keys(), or Object.entries() instead of for...in',
  },
];

/**
 * Source globs of the published packages (`packages/*` named `@pagopa/*`, not private), the
 * same set `bins/check-published-sensitive-data` packs.
 *
 * @returns One `packages/<dir>/src/**\/*.ts` glob per published package
 */
function publishedPackageSources() {
  // Resolved against this file, not the working directory: ESLint may run from a subdirectory.
  const packagesRoot = join(import.meta.dirname, 'packages');
  return readdirSync(packagesRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .flatMap((entry) => {
      let manifest;
      try {
        manifest = JSON.parse(readFileSync(join(packagesRoot, entry.name, 'package.json'), 'utf8'));
      } catch {
        return [];
      }
      const published =
        typeof manifest.name === 'string' && manifest.name.startsWith('@pagopa/') && manifest.private !== true;
      return published ? [`packages/${entry.name}/src/**/*.ts`] : [];
    });
}

const scriptRestrictedSyntaxRules = [
  // File writing → use go-common exporters
  {
    selector: "CallExpression[callee.object.name='fs'][callee.property.name='writeFile']",
    message:
      'Use go-common exporters (GOFileListExporter, GOJSONListExporter, GOCSVListExporter, GOHTMLListExporter) instead of fs.writeFile. See CONVENTIONS.md.',
  },
  {
    selector: "CallExpression[callee.object.name='fs'][callee.property.name='writeFileSync']",
    message: 'Use go-common exporters instead of fs.writeFileSync. See CONVENTIONS.md.',
  },
  {
    selector: "CallExpression[callee.object.name='fs'][callee.property.name='createWriteStream']",
    message: 'Use go-common exporters instead of fs.createWriteStream. See CONVENTIONS.md.',
  },
  // File reading for import → use go-common importers
  {
    selector: "CallExpression[callee.object.name='readline'][callee.property.name='createInterface']",
    message:
      'Use go-common importers (GOJSONListImporter, GOCSVListImporter, GOFileListImporter) instead of readline. See CONVENTIONS.md.',
  },
  // Direct process.env → use GOScript config
  {
    selector: "MemberExpression[object.name='process'][property.name='env']",
    message:
      'Use GOScript configuration (GOConfigReader / GOConfigParameterProvider) instead of process.env. See CONVENTIONS.md.',
  },
  // Direct EventEmitter → use GOEventEmitterBase
  {
    selector: "NewExpression[callee.name='EventEmitter']",
    message:
      'Extend GOEventEmitterBase from @pagopa/go-common/events instead of using EventEmitter directly. See CONVENTIONS.md.',
  },
];

export default tseslint.config(
  // An eslint-disable that no longer suppresses anything is an error: directives do not pile up.
  { linterOptions: { reportUnusedDisableDirectives: 'error' } },

  // Base ESLint recommended
  eslint.configs.recommended,

  // TypeScript ESLint recommended
  ...tseslint.configs.recommendedTypeChecked,

  // Global ignores
  {
    ignores: [
      'node_modules/',
      '**/node_modules/',
      // Archived scripts and functions: kept for reference, outside the workspace
      'archive/',
      // Output of the local tools (gitignored), such as the scaffold previews of gor2
      'data/',
      '**/.sst/',
      'packages/go-watchtower-client/src/generated/',
      'dist/',
      '**/dist/',
      'build/',
      'coverage/',
      'artifacts/',
      '**/artifacts/',
      '**/*.js',
      '**/*.cjs',
      '**/*.d.ts',
      '**/*.mjs',
      '.eslintrc.cjs',
      'knip.config.ts',
      'infra/**/sst.config.ts',
    ],
  },

  // Main configuration for TypeScript files
  {
    files: ['**/*.ts'],

    languageOptions: {
      ecmaVersion: 2024,
      sourceType: 'module',
      globals: {
        ...globals.node,
        ...globals.es2024,
      },
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },

    rules: {
      // ===== Naming Conventions =====
      '@typescript-eslint/naming-convention': [
        'error',
        // Classes, interfaces, types: UpperCamelCase
        {
          selector: ['class', 'interface', 'typeAlias', 'enum', 'typeParameter'],
          format: ['PascalCase'],
        },
        // Variables, functions, parameters: lowerCamelCase
        {
          selector: ['variable', 'function', 'parameter', 'method', 'accessor'],
          format: ['camelCase'],
          leadingUnderscore: 'allow',
        },
        // Constants: CONSTANT_CASE or camelCase or PascalCase
        {
          selector: 'variable',
          modifiers: ['const', 'global'],
          format: ['camelCase', 'UPPER_CASE', 'PascalCase'],
        },
        // Private fields: camelCase (NOT _underscore)
        {
          selector: 'memberLike',
          modifiers: ['private'],
          format: ['camelCase'],
          leadingUnderscore: 'forbid',
        },
      ],

      // ===== Type System =====
      // No any (use unknown instead)
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-unsafe-assignment': 'warn',
      '@typescript-eslint/no-unsafe-member-access': 'warn',
      '@typescript-eslint/no-unsafe-call': 'warn',
      '@typescript-eslint/no-unsafe-return': 'warn',

      // Array types: simple[] for simple types
      '@typescript-eslint/array-type': [
        'error',
        {
          default: 'array',
          readonly: 'generic',
        },
      ],

      // Prefer interface over type for objects
      '@typescript-eslint/consistent-type-definitions': ['error', 'interface'],

      // Explicit function return types for public APIs
      '@typescript-eslint/explicit-function-return-type': [
        'warn',
        {
          allowExpressions: true,
          allowTypedFunctionExpressions: true,
          allowHigherOrderFunctions: true,
        },
      ],

      // ===== Null & Undefined Handling =====
      '@typescript-eslint/no-unnecessary-type-assertion': 'error',
      '@typescript-eslint/prefer-optional-chain': 'error',
      '@typescript-eslint/prefer-nullish-coalescing': 'error',

      // ===== Iteration Rules =====
      '@typescript-eslint/prefer-for-of': 'error',
      'no-restricted-syntax': ['error', ...sharedRestrictedSyntaxRules],

      // ===== Import/Export Rules =====
      // No unused imports/vars
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_',
        },
      ],

      // ===== Functions & Methods =====
      'func-style': ['error', 'declaration', { allowArrowFunctions: true }],

      // ===== Control Flow =====
      'default-case': 'error',
      'default-case-last': 'error',
      eqeqeq: ['error', 'always', { null: 'ignore' }],

      // ===== Prohibited Patterns =====
      '@typescript-eslint/no-namespace': 'error',
      '@typescript-eslint/no-require-imports': 'error',
      '@typescript-eslint/ban-ts-comment': [
        'error',
        {
          'ts-ignore': 'allow-with-description',
          'ts-expect-error': 'allow-with-description',
          minimumDescriptionLength: 10,
        },
      ],
      '@typescript-eslint/no-non-null-assertion': 'warn',
      'no-var': 'error',
      'prefer-const': 'error',
      'no-array-constructor': 'error',
      'no-new-func': 'error',

      // ===== Code Quality =====
      'no-console': ['warn', { allow: ['warn', 'error'] }],
      'prefer-template': 'error',
      'no-useless-concat': 'error',

      // Async/Promise best practices
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-misused-promises': 'error',
      '@typescript-eslint/promise-function-async': 'error',
      'no-async-promise-executor': 'error',

      '@typescript-eslint/no-useless-constructor': 'error',

      // ===== Performance =====
      'prefer-regex-literals': 'error',

      // ===== Readonly & Immutability =====
      '@typescript-eslint/prefer-readonly': 'error',
    },
  },

  // Test files - relaxed rules
  {
    files: ['**/*.test.ts', '**/*.spec.ts'],
    rules: {
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-non-null-assertion': 'off',
      '@typescript-eslint/no-floating-promises': 'off',
    },
  },

  // CLI entry points and local test harnesses - allow console
  {
    files: ['**/src/index.ts', '**/src/main.ts', '**/cli.ts', '**/src/params.ts', '**/src/test-local.ts'],
    rules: {
      'no-console': 'off',
    },
  },

  // ===== Security: detect vulnerable patterns =====
  eslintPluginSecurity.configs.recommended,
  {
    files: ['**/*.ts'],
    rules: {
      'security/detect-eval-with-expression': 'warn',
      'security/detect-child-process': 'warn',
      'security/detect-unsafe-regex': 'warn',
      'security/detect-non-literal-require': 'warn',
      'security/detect-non-literal-fs-filename': 'warn',
      'security/detect-object-injection': 'off',
      'security/detect-new-buffer': 'warn',
      'security/detect-pseudoRandomBytes': 'warn',
      'security/detect-possible-timing-attacks': 'warn',
      'security/detect-bidi-characters': 'warn',
      'security/detect-buffer-noassert': 'warn',
      'security/detect-disable-mustache-escape': 'warn',
      'security/detect-no-csrf-before-method-override': 'warn',
      'security/detect-non-literal-regexp': 'off',
    },
  },

  // I/O boundary layers and infrastructure tools accept validated runtime paths by design.
  // Scripts are blocked from using fs directly via no-restricted-syntax.
  {
    files: [
      'packages/go-common/**/*.ts',
      'packages/go-aws/**/*.ts',
      'packages/go-script/**/*.ts',
      'packages/go-documents/**/*.ts',
      'packages/go-slack/**/*.ts',
      'packages/go-cli/**/*.ts',
      'packages/go-watchtower-client/**/*.ts',
      'infra/**/*.ts',
    ],
    rules: {
      'security/detect-non-literal-fs-filename': 'off',
    },
  },

  // OpenAPI consumer aliases intentionally index generated paths by their wire literals.
  {
    files: ['packages/go-watchtower-client/src/WatchtowerTypes.ts'],
    rules: {
      'no-restricted-syntax': 'off',
    },
  },

  // Bins tooling - infrastructure tools that operate on the filesystem by design
  {
    files: ['bins/**/*.ts'],
    rules: {
      'security/detect-non-literal-fs-filename': 'off',
      'no-console': 'off',
    },
  },

  // G-pub-3: no account id literal in the published packages' code.
  {
    files: publishedPackageSources(),
    ignores: ['**/__tests__/**', '**/*.test.ts', '**/__baseline__/**'],
    rules: {
      'no-restricted-syntax': [
        'error',
        ...sharedRestrictedSyntaxRules,
        {
          selector: 'Literal[value=/^[0-9]{12}$/]',
          message: 'account id nel codice pubblicato: usa un account logico',
        },
      ],
    },
  },

  // import rules of go-runbook checked on the import specifier.
  // dependency-cruiser keeps the path rules, but workspace packages resolve to dist/, which it
  // excludes: on those imports it neither sees `import type` nor can be relied upon to keep the
  // edge. These blocks enforce, independently of resolution:
  // - go-aws-root-type-only: the go-aws root loads client-sts at runtime, types only;
  // - only-runtime-touches-sdk: no @aws-sdk and no go-aws subpath but ./cloudwatch-logs/insights and ./profiles;
  // - engine-is-a-foundation: the engine imports nothing from go-aws nor the go-common I/O areas;
  // - no self-import of @pagopa/go-runbook, which would bypass every path rule.
  ...goRunbookImportRules(),

  // ===== SonarJS: duplicated and redundant code =====
  // Added for the duplication family, which jscpd cannot cover: jscpd compares
  // tokens across files and stops reporting a copy the moment it drifts, while
  // these rules read the AST inside one file and catch a clone that was edited.
  // The recommended set is enabled whole so new rules arrive switched on, then
  // trimmed below. Counts are the violations present when the plugin was added.
  sonarjs.configs.recommended,
  {
    files: ['**/*.ts'],
    rules: {
      // Style opinions that contradict conventions this repo already settled.
      'sonarjs/cognitive-complexity': 'off', // 73: threshold is not ours to adopt
      'sonarjs/no-nested-conditional': 'off', // 28
      'sonarjs/no-nested-template-literals': 'off', // 16
      'sonarjs/function-return-type': 'off', // 14
      'sonarjs/use-type-alias': 'off', // 6: we prefer interfaces, see CLAUDE.md
      'sonarjs/todo-tag': 'off', // 7: TODO comments are allowed here
      'sonarjs/concise-regex': 'off', // 6
      'sonarjs/prefer-regexp-exec': 'off', // 6
      'sonarjs/single-character-alternation': 'off', // 2
      'sonarjs/regex-complexity': 'off', // 1

      // False positives on this codebase.
      // `sort()` without a comparator is the intent wherever we order strings.
      'sonarjs/no-alphabetical-sort': 'off', // 54
      // Flags defensive checks on values TypeScript types as always present,
      // such as `Error.captureStackTrace !== undefined` for non-V8 runtimes.
      'sonarjs/different-types-comparison': 'off', // 22
      // Scripts invoke `pnpm`, `git` and `aws` by name on purpose.
      'sonarjs/no-os-command-from-path': 'off', // 8
      // `Math.random` is used for jitter and ids, never for secrets.
      'sonarjs/pseudo-random': 'off', // 8
      // `/tmp` is the only writable directory in a Lambda.
      'sonarjs/publicly-writable-directories': 'off', // 25
      // VPC CIDRs belong in the infrastructure config.
      'sonarjs/no-hardcoded-ip': 'off', // 6
      // `void` marks a deliberately discarded promise or value.
      'sonarjs/void-use': 'off', // 4

      // Already covered by a rule this config enables.
      'sonarjs/no-unused-vars': 'off', // 7: @typescript-eslint/no-unused-vars

      // Worth revisiting, switched off only to keep the baseline green:
      // super-linear-regex (10, ReDoS), no-ignored-exceptions (7, all in
      // go-cli), deprecation (3).
      'sonarjs/super-linear-regex': 'off',
      'sonarjs/no-ignored-exceptions': 'off',
      'sonarjs/deprecation': 'off',
    },
  },

  // Test files legitimately hardcode fixtures: http:// URLs, sample credentials,
  // exact floats and /tmp paths are the data under test, not a defect.
  {
    files: ['**/*.test.ts', '**/*.spec.ts'],
    rules: {
      'sonarjs/assertions-in-tests': 'off',
      'sonarjs/no-clear-text-protocols': 'off',
      'sonarjs/no-floating-point-equality': 'off',
      'sonarjs/no-hardcoded-passwords': 'off',
      'sonarjs/no-misleading-array-reverse': 'off',
      'sonarjs/no-trivial-assertions': 'off',
    },
  },

  // ===== Scripts: enforce go-common usage =====
  // Prevents scripts from reimplementing features already provided by @pagopa/go-common and @go-automation/go-script.
  // Bypass with: // eslint-disable-next-line <rule> -- <justification>
  // See CONVENTIONS.md for the full mapping of go-common capabilities.
  {
    files: ['scripts/**/*.ts'],
    ignores: ['**/*.test.ts', '**/*.spec.ts', '**/cron.ts'],
    rules: {
      // ---- Restricted third-party packages ----
      'no-restricted-imports': [
        'error',
        {
          paths: [
            // CSV processing → GOCSVListExporter / GOCSVListImporter
            {
              name: 'csv-stringify',
              message: 'Use GOCSVListExporter from @pagopa/go-common/exporters. See CONVENTIONS.md.',
            },
            {
              name: 'csv-stringify/sync',
              message: 'Use GOCSVListExporter from @pagopa/go-common/exporters. See CONVENTIONS.md.',
            },
            {
              name: 'csv-parse',
              message: 'Use GOCSVListImporter from @pagopa/go-common/importers. See CONVENTIONS.md.',
            },
            {
              name: 'csv-parse/sync',
              message: 'Use GOCSVListImporter from @pagopa/go-common/importers. See CONVENTIONS.md.',
            },
            // Prompts → GOPrompt
            {
              name: 'prompts',
              message: 'Use GOPrompt from @go-automation/go-script. See CONVENTIONS.md.',
            },
            {
              name: '@inquirer/prompts',
              message: 'Use GOPrompt from @go-automation/go-script. See CONVENTIONS.md.',
            },
            {
              name: 'enquirer',
              message: 'Use GOPrompt from @go-automation/go-script. See CONVENTIONS.md.',
            },
            {
              name: 'inquirer',
              message: 'Use GOPrompt from @go-automation/go-script. See CONVENTIONS.md.',
            },
            // Spinners / progress → GOMultiSpinner / GOLoadingBar
            {
              name: 'ora',
              message: 'Use GOMultiSpinner or GOLoadingBar from @go-automation/go-script. See CONVENTIONS.md.',
            },
            {
              name: 'cli-spinners',
              message: 'Use GOMultiSpinner or GOLoadingBar from @go-automation/go-script. See CONVENTIONS.md.',
            },
            // Colors → GOLogger (handles colors internally)
            {
              name: 'chalk',
              message: 'Use GOLogger from @pagopa/go-common/logging for colored output. See CONVENTIONS.md.',
            },
            {
              name: 'kleur',
              message: 'Use GOLogger from @pagopa/go-common/logging for colored output. See CONVENTIONS.md.',
            },
            {
              name: 'picocolors',
              message: 'Use GOLogger from @pagopa/go-common/logging for colored output. See CONVENTIONS.md.',
            },
            {
              name: 'colorette',
              message: 'Use GOLogger from @pagopa/go-common/logging for colored output. See CONVENTIONS.md.',
            },
            // HTTP client → GOHttpClient
            {
              name: 'undici',
              message: 'Use GOHttpClient from @pagopa/go-common/http. See CONVENTIONS.md.',
            },
            {
              name: 'node-fetch',
              message: 'Use GOHttpClient from @pagopa/go-common/http. See CONVENTIONS.md.',
            },
            {
              name: 'axios',
              message: 'Use GOHttpClient from @pagopa/go-common/http. See CONVENTIONS.md.',
            },
            {
              name: 'got',
              message: 'Use GOHttpClient from @pagopa/go-common/http. See CONVENTIONS.md.',
            },
            // CLI argument parsing → GOScript / GOConfigReader
            {
              name: 'yargs',
              message: 'Use GOScript config from @go-automation/go-script. See CONVENTIONS.md.',
            },
            {
              name: 'commander',
              message: 'Use GOScript config from @go-automation/go-script. See CONVENTIONS.md.',
            },
            {
              name: 'minimist',
              message: 'Use GOScript config from @go-automation/go-script. See CONVENTIONS.md.',
            },
            {
              name: 'meow',
              message: 'Use GOScript config from @go-automation/go-script. See CONVENTIONS.md.',
            },
            // Tables → GOTableFormatter
            {
              name: 'cli-table3',
              message: 'Use GOTableFormatter from @pagopa/go-common/render. See CONVENTIONS.md.',
            },
            {
              name: 'table',
              message: 'Use GOTableFormatter from @pagopa/go-common/render. See CONVENTIONS.md.',
            },
            // Logging → GOLogger
            {
              name: 'winston',
              message: 'Use GOLogger from @pagopa/go-common/logging. See CONVENTIONS.md.',
            },
            {
              name: 'pino',
              message: 'Use GOLogger from @pagopa/go-common/logging. See CONVENTIONS.md.',
            },
            {
              name: 'bunyan',
              message: 'Use GOLogger from @pagopa/go-common/logging. See CONVENTIONS.md.',
            },
            {
              name: 'log4js',
              message: 'Use GOLogger from @pagopa/go-common/logging. See CONVENTIONS.md.',
            },
            // YAML → go-common utilities
            {
              name: 'yaml',
              message: 'Use utilities from @pagopa/go-common. See CONVENTIONS.md.',
            },
            {
              name: 'js-yaml',
              message: 'Use utilities from @pagopa/go-common. See CONVENTIONS.md.',
            },
          ],
        },
      ],

      // ---- Restricted code patterns ----
      // Flat config replaces per-rule arrays, so scripts must explicitly include both
      // the shared type-system restrictions and the script-specific go-common rules.
      'no-restricted-syntax': ['error', ...sharedRestrictedSyntaxRules, ...scriptRestrictedSyntaxRules],
    },
  },

  // ===== main.ts structure — encourage single-responsibility =====
  // These are advisory warnings (won't block CI).
  // main.ts should only contain the main() function; everything else belongs in libs/.
  {
    files: ['scripts/**/src/main.ts'],
    plugins: { 'go-automation': goAutomationPlugin },
    rules: {
      // Only main() allowed — move helpers to libs/
      'go-automation/no-extra-functions-in-main': 'error',
      // File too long → likely has helper functions that belong in libs/
      'max-lines': ['error', { max: 200, skipBlankLines: true, skipComments: true }],
      // Single function too large → split logic into libs/
      'max-lines-per-function': ['error', { max: 80, skipBlankLines: true, skipComments: true }],
      // High cyclomatic complexity → too many branches, extract into libs/
      complexity: ['error', { max: 15 }],
    },
  },

  // ===== Lambda functions =====
  {
    files: ['functions/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'readline',
              message: 'Lambda code must not depend on interactive terminal input.',
            },
            {
              name: 'node:readline',
              message: 'Lambda code must not depend on interactive terminal input.',
            },
            {
              name: 'readline/promises',
              message: 'Lambda code must not depend on interactive terminal input.',
            },
            {
              name: 'node:readline/promises',
              message: 'Lambda code must not depend on interactive terminal input.',
            },
            {
              name: 'inquirer',
              message: 'Lambda code must not depend on interactive terminal input.',
            },
            {
              name: 'prompts',
              message: 'Lambda code must not depend on interactive terminal input.',
            },
            {
              name: '@inquirer/prompts',
              message: 'Lambda code must not depend on interactive terminal input.',
            },
            {
              name: 'enquirer',
              message: 'Lambda code must not depend on interactive terminal input.',
            },
          ],
          patterns: [
            {
              group: ['**/src/*', '**/src/**'],
              message: 'Import other workspaces through their package exports, not through src/* paths.',
            },
          ],
        },
      ],
      'no-restricted-properties': [
        'error',
        {
          object: 'process',
          property: 'stdin',
          message: 'Lambda code must not read from stdin.',
        },
      ],
    },
  },
  {
    files: ['functions/**/src/handler.ts'],
    plugins: { 'go-automation': goAutomationPlugin },
    rules: {
      'go-automation/lambda-requires-handler-export': 'error',
      'no-console': 'off',
    },
  },
  {
    files: ['functions/**/src/test-local.ts'],
    rules: {
      'no-console': 'off',
    },
  },

  // Turns off the rules that conflict with Prettier - MUST be last. Prettier itself runs on its own
  // (bins/check.sh format), not inside ESLint.
  eslintConfigPrettier,
);

/**
 * ESLint blocks enforcing the go-runbook import rules on the import specifier.
 *
 * @returns Flat-config blocks for toolkits/inventory, their named debt, and the engine
 */
function goRunbookImportRules() {
  const RULE = '@typescript-eslint/no-restricted-imports';
  const SPEC = '';
  const goAwsRootTypeOnly = {
    name: '@pagopa/go-aws',
    allowTypeImports: true,
    message: `The go-aws root loads client-sts at runtime: import types only ${SPEC}.`,
  };
  const selfImport = {
    group: ['@pagopa/go-runbook', '@pagopa/go-runbook/*'],
    message: `Import go-runbook modules by relative path: a self-import bypasses the layer rules ${SPEC}.`,
  };
  const sdk = {
    // Anchored: exempts exactly the SDK-free ./cloudwatch-logs/insights and ./profiles, not the parent ./cloudwatch-logs.
    regex: '^(?:@aws-sdk/|@pagopa/go-aws/(?!(?:cloudwatch-logs/insights|profiles)$))',
    message: `Only runtime/ uses the AWS SDK; outside it go-aws offers only ./cloudwatch-logs/insights and ./profiles ${SPEC}.`,
  };
  return [
    {
      files: ['packages/go-runbook/src/toolkits/**/*.ts', 'packages/go-runbook/src/inventory/**/*.ts'],
      ignores: ['**/__tests__/**'],
      rules: { [RULE]: ['error', { paths: [goAwsRootTypeOnly], patterns: [sdk, selfImport] }] },
    },
    {
      files: ['packages/go-runbook/src/engine/**/*.ts'],
      ignores: ['**/__tests__/**'],
      rules: {
        [RULE]: [
          'error',
          {
            paths: [{ name: '@pagopa/go-aws', message: `The engine knows no AWS ${SPEC}.` }],
            patterns: [
              { group: ['@aws-sdk/*', '@pagopa/go-aws/*'], message: `The engine knows no AWS ${SPEC}.` },
              {
                group: [
                  '@pagopa/go-common/http',
                  '@pagopa/go-common/files',
                  '@pagopa/go-common/importers',
                  '@pagopa/go-common/exporters',
                  '@pagopa/go-common/process',
                ],
                message: `The engine does no I/O: it imports no go-common I/O area ${SPEC}.`,
              },
              selfImport,
            ],
          },
        ],
      },
    },
  ];
}
