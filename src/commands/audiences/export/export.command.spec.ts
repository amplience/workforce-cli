import {captureOutput} from '@oclif/test'
import {readFile, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {Audience} from '../../../types/audiences.js'

import AudiencesExport from './export.command.js'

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

/** Mock fetch to return a single page of audiences with no further pages. */
function mockAudiences(audiences: Audience[]): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({
      json: async () => ({
        data: {
          node: {
            contentGenerationAudiences: {
              edges: audiences.map((node) => ({node})),
              pageInfo: {endCursor: null, hasNextPage: false, hasPreviousPage: false, startCursor: null},
            },
          },
        },
      }),
      ok: true,
      status: 200,
      statusText: 'OK',
    })),
  )
}

function audience(overrides: Partial<Audience> & {id: string}): Audience {
  return {
    ageRangeMax: 30,
    ageRangeMin: 18,
    description: null,
    gender: 'female',
    label: overrides.id,
    ...overrides,
  }
}

describe('audiences export', () => {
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
    vi.unstubAllGlobals()
    storedProfiles = undefined
  })

  it('errors when no default profile is set', async () => {
    const {error} = await captureOutput(async () => AudiencesExport.run([]))
    expect(error?.message).to.contain('No default profile is set')
  })

  it('exports audiences as NDJSON by default, one per line', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    const first = audience({id: 'first'})
    const second = audience({id: 'second'})
    mockAudiences([first, second])

    const {stdout} = await captureOutput(async () => AudiencesExport.run([]))

    const lines = stdout.trimEnd().split('\n')
    expect(lines).to.have.length(2)
    expect(JSON.parse(lines[0])).to.deep.equal(first)
    expect(JSON.parse(lines[1])).to.deep.equal(second)
  })

  it('exports a JSON array when --output json is used', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    const first = audience({id: 'first'})
    mockAudiences([first])

    const {stdout} = await captureOutput(async () => AudiencesExport.run(['--output', 'json']))

    const parsed = JSON.parse(stdout) as Audience[]
    expect(parsed).to.deep.equal([first])
  })

  it('returns the exported audiences as JSON', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockAudiences([audience({id: 'aud-1'})])

    const {result} = await captureOutput<Audience[]>(async () => AudiencesExport.run(['--json']))

    expect(result).to.have.length(1)
    expect(result?.[0].id).to.equal('aud-1')
  })
})
