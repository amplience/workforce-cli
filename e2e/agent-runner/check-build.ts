/**
 * Agent layer: runs the same build checks as `pnpm test:e2e` without Vitest (`pnpm e2e:agent:check`).
 *
 * The qa-runner skill runs this in its Prepare step. It exits non-zero with a readable message when `dist/` is
 * missing or a stale `oclif.manifest.json` does not list a built command. See ../support/global-setup.ts.
 */
import setup from '../support/global-setup.js'

try {
  setup()
  process.stdout.write('ok\n')
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`)
  process.exitCode = 1
}
