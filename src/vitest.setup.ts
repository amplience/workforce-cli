import {mkdtempSync, rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {afterAll, vi} from 'vitest'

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
