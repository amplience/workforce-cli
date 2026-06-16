import {defineConfig} from 'vitest/config'

export default defineConfig({
  test: {
    disableConsoleIntercept: true,
    // setupFiles: ["./src/vitest.setup.ts"],
  },
})
