import {captureOutput} from '@oclif/test'
import {readFile, stat, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {Audience} from '../../../types/audiences.js'

import {confirm, input} from '../../../lib/prompts.js'
import AudiencesUpdate from './update.command.js'

vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>()
  return {
    ...actual,
    mkdir: vi.fn(),
    readFile: vi.fn(),
    stat: vi.fn(),
    writeFile: vi.fn(),
  }
})

vi.mock('../../../lib/prompts.js', () => ({
  confirm: vi.fn(),
  input: vi.fn(),
}))

const readFileMock = vi.mocked(readFile)
const statMock = vi.mocked(stat)
const writeFileMock = vi.mocked(writeFile)
const inputMock = vi.mocked(input)
const confirmMock = vi.mocked(confirm)

const existing: Audience = {
  ageRangeMax: 30,
  ageRangeMin: 18,
  description: 'Fashion-forward shoppers',
  gender: 'female',
  id: 'aud-1',
  label: 'Young adults',
}

/**
 * Mock fetch so the list query returns `audiences` and the update mutation
 * echoes the merged input back as the updated audience.
 */
function mockAudiences(audiences: Audience[]): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, init: {body: string}) => {
      const {query, variables} = JSON.parse(init.body) as {query: string; variables: Record<string, unknown>}

      if (query.includes('updateContentGenerationAudience')) {
        const input = variables.input as Partial<Audience> & {id: string}
        return {
          json: async () => ({data: {updateContentGenerationAudience: {description: null, ...input}}}),
          ok: true,
          status: 200,
          statusText: 'OK',
        }
      }

      return {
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
      }
    }),
  )
}

function updateInput(): Record<string, unknown> {
  const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
  const call = fetchMock.mock.calls.find(([, init]) =>
    (init as {body: string}).body.includes('updateContentGenerationAudience'),
  ) as [string, {body: string}]
  const {variables} = JSON.parse(call[1].body) as {variables: {input: Record<string, unknown>}}
  return variables.input
}

describe('audiences update', () => {
  let originalColumns: string | undefined
  let storedProfiles: string | undefined

  beforeEach(() => {
    vi.clearAllMocks()
    confirmMock.mockResolvedValue(true)
    statMock.mockRejectedValue(new Error('ENOENT'))

    originalColumns = process.env.COLUMNS
    process.env.COLUMNS = '200'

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
    process.env.COLUMNS = originalColumns
    vi.clearAllMocks()
    vi.unstubAllGlobals()
    storedProfiles = undefined
  })

  it('errors when no default profile is set', async () => {
    const {error} = await captureOutput(async () => AudiencesUpdate.run(['--id', 'aud-1', '--label', 'New']))
    expect(error?.message).to.contain('No default profile is set')
  })

  it('merges flag overrides onto the existing audience', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockAudiences([existing])

    await captureOutput(async () =>
      AudiencesUpdate.run(['--id', 'aud-1', '--label', 'Renamed', '--age-range-max', '40']),
    )

    expect(updateInput()).to.deep.equal({
      ageRangeMax: 40,
      ageRangeMin: 18,
      description: 'Fashion-forward shoppers',
      gender: 'female',
      id: 'aud-1',
      label: 'Renamed',
    })
  })

  it('errors when the id does not match any audience', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockAudiences([existing])

    const {error} = await captureOutput(async () => AudiencesUpdate.run(['--id', 'missing', '--label', 'New']))
    expect(error?.message).to.contain('No audience found with id "missing"')
  })

  it('errors when no update field is provided under --force', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockAudiences([existing])

    const {error} = await captureOutput(async () => AudiencesUpdate.run(['--id', 'aud-1', '--force']))
    expect(error?.message).to.contain('Provide at least one field to update')
  })

  it('prompts for fields when none are supplied, keeping blanks unchanged', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockAudiences([existing])

    inputMock
      .mockResolvedValueOnce('Renamed') // Label
      .mockResolvedValueOnce('') // Min age (unchanged)
      .mockResolvedValueOnce('35') // Max age
      .mockResolvedValueOnce('') // Gender (unchanged)
      .mockResolvedValueOnce('') // Description (unchanged)

    await captureOutput(async () => AudiencesUpdate.run(['--id', 'aud-1']))

    expect(updateInput()).to.deep.equal({
      ageRangeMax: 35,
      ageRangeMin: 18,
      description: 'Fashion-forward shoppers',
      gender: 'female',
      id: 'aud-1',
      label: 'Renamed',
    })
  })

  it('updates from a --file body', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockAudiences([existing])

    const file = JSON.stringify({gender: 'unisex', id: 'aud-1', label: 'From file'})

    await captureOutput(async () => AudiencesUpdate.run(['--file', file]))

    expect(updateInput()).to.deep.equal({
      ageRangeMax: 30,
      ageRangeMin: 18,
      description: 'Fashion-forward shoppers',
      gender: 'unisex',
      id: 'aud-1',
      label: 'From file',
    })
  })

  it('aborts when the user declines the confirmation', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockAudiences([existing])
    confirmMock.mockResolvedValue(false)

    const {error} = await captureOutput(async () => AudiencesUpdate.run(['--id', 'aud-1', '--label', 'New']))

    expect(error?.message).to.contain('Aborted')
    expect(updateInputWasSent()).to.equal(false)
  })

  it('returns the updated audience as JSON', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockAudiences([existing])

    const {result} = await captureOutput<Audience>(async () =>
      AudiencesUpdate.run(['--id', 'aud-1', '--label', 'Renamed', '--json']),
    )

    expect(result?.label).to.equal('Renamed')
  })
})

function updateInputWasSent(): boolean {
  const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
  return fetchMock.mock.calls.some(([, init]) =>
    (init as {body: string}).body.includes('updateContentGenerationAudience'),
  )
}
