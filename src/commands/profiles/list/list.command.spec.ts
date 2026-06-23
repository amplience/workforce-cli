import {Config} from '@oclif/core'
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
  let config: Config
  let storedProfiles: string | undefined

  beforeEach(async () => {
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

    config = await Config.load({root: process.cwd()})
  })

  afterEach(() => {
    vi.clearAllMocks()
    storedProfiles = undefined
  })

  it('reports when no profiles exist', async () => {
    const {stdout} = await captureOutput(async () => ProfilesList.run([], config))
    expect(stdout).to.contain('No profiles found')
  })

  it('lists profiles alphabetically', async () => {
    storedProfiles = JSON.stringify({
      default: 'dev',
      profiles: {dev: {token: 'abc123'}, staging: {token: 'abc123'}},
    })

    const {stdout} = await captureOutput(async () => ProfilesList.run([], config))
    expect(stdout).to.contain('dev')
    expect(stdout).to.contain('staging')
    expect(stdout.indexOf('dev')).to.be.lessThan(stdout.indexOf('staging'))
  })

  it('returns profiles as JSON', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {token: 'abc123'}}})

    const {result} = await captureOutput<string[]>(async () => ProfilesList.run(['--json'], config))
    expect(result).to.deep.equal(['dev'])
  })
})
