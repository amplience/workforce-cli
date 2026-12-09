import {defineConfig} from 'vitest/config'

export default defineConfig({
  test: {
    fileParallelism: false,
    globalSetup: ['./e2e/support/global-setup.ts'],
    include: ['e2e/**/*.e2e.ts'],
    testTimeout: 30_000,
  },
})
