import {includeIgnoreFile} from '@eslint/compat'
import oclif from 'eslint-config-oclif'
import prettier from 'eslint-config-prettier'
import path from 'node:path'
import {fileURLToPath} from 'node:url'

const gitignorePath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '.gitignore')

export default [
  includeIgnoreFile(gitignorePath),
  ...oclif,
  prettier,
  {
    rules: {
      // Sequential awaits are intentional (pagination, rate limiting, ordered imports).
      'no-await-in-loop': 'off',
    },
  },
  {
    files: ['src/vitest.setup.ts'],
    rules: {
      // A global test setup file, not a test suite — its top-level `afterAll` is expected.
      'mocha/no-top-level-hooks': 'off',
    },
  },
]
