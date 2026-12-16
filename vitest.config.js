import {defineConfig} from 'vitest/config'

export default defineConfig({
  test: {
    disableConsoleIntercept: true,
    env: {
      GRAPHQL_ENDPOINT: 'https://api.amplience.net/graphql',
    },
    setupFiles: ['./src/vitest.setup.ts'],
    testTimeout: 10_000,
  },
})
