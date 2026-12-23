import {includeIgnoreFile} from '@eslint/compat'
import oclif from 'eslint-config-oclif'
import prettier from 'eslint-config-prettier'
import path from 'node:path'
import {fileURLToPath} from 'node:url'

const gitignorePath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '.gitignore')

// Rules introduced by eslint-config-oclif v7 (via eslint-config-xo) that the codebase
// hasn't adopted yet. Kept off to hold lint at the v6 baseline; enable incrementally.
const notYetAdoptedOclifV7Rules = {
  '@typescript-eslint/array-type': 'off',
  '@typescript-eslint/consistent-generic-constructors': 'off',
  '@typescript-eslint/consistent-indexed-object-style': 'off',
  '@typescript-eslint/consistent-type-assertions': 'off',
  '@typescript-eslint/consistent-type-definitions': 'off',
  '@typescript-eslint/consistent-type-imports': 'off',
  '@typescript-eslint/no-base-to-string': 'off',
  '@typescript-eslint/no-confusing-void-expression': 'off',
  '@typescript-eslint/no-dynamic-delete': 'off',
  '@typescript-eslint/no-empty-function': 'off',
  '@typescript-eslint/no-floating-promises': 'off',
  '@typescript-eslint/no-loop-func': 'off',
  // GraphQL responses use `null` for absent values, so `null` types are deliberate.
  '@typescript-eslint/no-restricted-types': 'off',
  '@typescript-eslint/no-shadow': 'off',
  '@typescript-eslint/no-unnecessary-type-arguments': 'off',
  '@typescript-eslint/no-unnecessary-type-assertion': 'off',
  '@typescript-eslint/no-unnecessary-type-conversion': 'off',
  '@typescript-eslint/no-unsafe-argument': 'off',
  '@typescript-eslint/no-unsafe-assignment': 'off',
  '@typescript-eslint/no-unsafe-call': 'off',
  '@typescript-eslint/no-unsafe-member-access': 'off',
  '@typescript-eslint/no-unsafe-return': 'off',
  '@typescript-eslint/non-nullable-type-assertion-style': 'off',
  '@typescript-eslint/prefer-optional-chain': 'off',
  '@typescript-eslint/promise-function-async': 'off',
  '@typescript-eslint/restrict-plus-operands': 'off',
  '@typescript-eslint/strict-void-return': 'off',
  '@typescript-eslint/switch-exhaustiveness-check': 'off',
  '@typescript-eslint/use-unknown-in-catch-callback-variable': 'off',
  'import-x/first': 'off',
  'import-x/no-anonymous-default-export': 'off',
  'import-x/no-duplicates': 'off',
  'n/prefer-global/buffer': 'off',
  'require-unicode-regexp': 'off',
  'unicorn/consistent-boolean-name': 'off',
  'unicorn/consistent-class-member-order': 'off',
  'unicorn/consistent-conditional-object-spread': 'off',
  'unicorn/max-nested-calls': 'off',
  'unicorn/no-array-sort': 'off',
  'unicorn/no-break-in-nested-loop': 'off',
  'unicorn/no-computed-property-existence-check': 'off',
  'unicorn/no-error-property-assignment': 'off',
  'unicorn/no-immediate-mutation': 'off',
  'unicorn/no-negated-array-predicate': 'off',
  'unicorn/no-non-function-verb-prefix': 'off',
  'unicorn/no-return-array-push': 'off',
  'unicorn/no-unnecessary-boolean-comparison': 'off',
  'unicorn/no-unnecessary-global-this': 'off',
  'unicorn/no-unsafe-string-replacement': 'off',
  'unicorn/no-useless-collection-argument': 'off',
  'unicorn/operator-assignment': 'off',
  'unicorn/prefer-array-from-async': 'off',
  'unicorn/prefer-continue': 'off',
  'unicorn/prefer-else-if': 'off',
  'unicorn/prefer-iterator-to-array': 'off',
  'unicorn/prefer-number-is-safe-integer': 'off',
  'unicorn/prefer-simple-condition-first': 'off',
  'unicorn/prefer-split-limit': 'off',
  'unicorn/prefer-string-repeat': 'off',
  'unicorn/prefer-unicode-code-point-escapes': 'off',
}

export default [
  includeIgnoreFile(gitignorePath),
  // Vendored agent skills are third-party sources, not part of this project.
  {ignores: ['.agents/**']},
  ...oclif,
  prettier,
  {
    rules: {
      ...notYetAdoptedOclifV7Rules,
      // eslint-config-oclif v6 settings: blank lines around methods, none between fields.
      '@stylistic/lines-between-class-members': [
        'error',
        {
          enforce: [
            {blankLine: 'always', next: 'method', prev: '*'},
            {blankLine: 'always', next: 'field', prev: 'method'},
            {blankLine: 'never', next: 'field', prev: 'field'},
          ],
        },
        {exceptAfterOverload: true, exceptAfterSingleLine: false},
      ],
      // Sequential awaits are intentional (pagination, rate limiting, ordered imports).
      'no-await-in-loop': 'off',
      // eslint-plugin-unicorn now normalises `node:` specifiers, so the oclif config's
      // `node:path` key no longer matches; restore its intent of allowing named imports.
      'unicorn/import-style': ['error', {styles: {path: {named: true}}}],
    },
  },
  {
    files: ['**/*.spec.ts'],
    rules: {
      // Nested describe/it blocks plus assertion callbacks routinely exceed the limit.
      'max-nested-callbacks': 'off',
    },
  },
]
