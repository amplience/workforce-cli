import {defineConfig} from 'vitest/config'

export default defineConfig({
  test: {
    disableConsoleIntercept: true,
    // Scenarios spawn a real CLI process; run them one file at a time so their
    // temporary HOME directories and mock servers never interfere.
    fileParallelism: false,
    // Building or packing the CLI once before any scenario runs can take a
    // while, so give the global setup and each scenario generous timeouts.
    globalSetup: ['./e2e/setup/global-setup.ts'],
    hookTimeout: 120_000,
    include: ['e2e/**/*.spec.ts'],
    testTimeout: process.platform === 'win32' ? 110_000 : 30_000,
    typecheck: {
      tsconfig: './e2e/tsconfig.e2e.json',
    },
  },
})
