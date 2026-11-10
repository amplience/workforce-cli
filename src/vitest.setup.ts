import {mkdtempSync, rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {afterAll, beforeEach, vi} from 'vitest'

// Every test file gets an isolated fake home directory, so code under test that
// resolves paths from `os.homedir()` (credentials, error reports, import
// backups) never reads or writes the real developer machine's home directory.
const fakeHome = mkdtempSync(path.join(tmpdir(), 'workforce-cli-test-home-'))

vi.mock('node:os', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:os')>()
  return {...actual, homedir: () => fakeHome}
})

afterAll(() => {
  rmSync(fakeHome, {force: true, recursive: true})
})

// Tests default to an interactive terminal so prompt-driven behaviour can be exercised;
// specs covering non-interactive behaviour override `isTTY` themselves. Set per test
// rather than at load, since oclif inspects stderr (getWindowSize) when it is first imported.
beforeEach(() => {
  Object.defineProperty(process.stderr, 'isTTY', {configurable: true, value: true, writable: true})
})
