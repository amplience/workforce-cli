import {runCommand} from '@oclif/test'
import {mkdtemp} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {afterEach, beforeEach, describe, expect, it} from 'vitest'

// A smoke test that exercises `BaseCommandWithProfile` through oclif's real
// command-execution pipeline (init → flag parsing → profile resolution) via
// `runCommand`, rather than calling the command class directly. This proves the
// built command loads and runs end-to-end. `runCommand` loads the command
// outside vitest's module graph, so it reads the real filesystem — we point
// HOME at an empty temp dir so no credentials exist and profile resolution
// fails deterministically.
describe('BaseCommandWithProfile via runCommand', () => {
  let originalHome: string | undefined

  beforeEach(async () => {
    originalHome = process.env.HOME
    process.env.HOME = await mkdtemp(path.join(tmpdir(), 'workforce-cli-'))
  })

  afterEach(() => {
    process.env.HOME = originalHome
  })

  it('errors when no default profile is set', async () => {
    const {error} = await runCommand(['flows', 'get'])
    expect(error?.message).toContain('No default profile is set')
  })
})
