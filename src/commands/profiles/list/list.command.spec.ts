import {captureOutput} from '@oclif/test'
import {readFile, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import ProfilesList from './list.command.js'

vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>()
  return {
    ...actual,
    mkdir: vi.fn(),
    readFile: vi.fn(),
    writeFile: vi.fn(),
  }
})

const readFileMock = vi.mocked(readFile)
const writeFileMock = vi.mocked(writeFile)

describe('profiles list', () => {
  let storedProfiles: string | undefined

  beforeEach(() => {
    readFileMock.mockImplementation(async () => {
      if (storedProfiles === undefined) {
        const error = new Error('ENOENT') as Error & {code: string}
        error.code = 'ENOENT'
        throw error
      }

      return storedProfiles
    })

    writeFileMock.mockImplementation(async (_path, data) => {
      storedProfiles = data as string
    })
  })

  afterEach(() => {
    vi.clearAllMocks()
    storedProfiles = undefined
  })

  it('reports when no profiles exist', async () => {
    const {stdout} = await captureOutput(async () => ProfilesList.run([]))
    expect(stdout).toEqual(`No profiles found. Add one with "workforce profiles add".\n`)
  })

  it('lists profiles alphabetically', async () => {
    storedProfiles = JSON.stringify({
      default: 'dev',
      profiles: {dev: {token: 'abc123'}, staging: {token: 'abc123'}},
    })

    const {stdout} = await captureOutput(async () => ProfilesList.run([]))
    expect(stdout).toMatchInlineSnapshot(`
      "
        ┌──────────────┬─────────┐
        │ Profile Name │ Default │
        ├──────────────┼─────────┤
        │ dev          │    ✔    │
        ├──────────────┼─────────┤
        │ staging      │         │
        └──────────────┴─────────┘
      "
    `)
  })

  it('returns profiles as JSON', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {token: 'abc123'}}})

    const {result} = await captureOutput<string[]>(async () => ProfilesList.run(['--json']))
    expect(result).to.deep.equal(['dev'])
  })
})
