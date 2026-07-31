import {captureOutput} from '@oclif/test'
import {readFile, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {Audience, PageInfo} from '../../../types/audiences.js'

import AudiencesList from './list.command.js'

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

function mockAudiences(audiences: Audience[], pageInfo?: Partial<PageInfo>): void {
  const fetchMock = vi.fn(async () => ({
    json: async () => ({
      data: {
        node: {
          contentGenerationAudiences: {
            edges: audiences.map((audience) => ({node: audience})),
            pageInfo: {
              endCursor: null,
              hasNextPage: false,
              hasPreviousPage: false,
              startCursor: null,
              ...pageInfo,
            },
          },
        },
      },
    }),
    ok: true,
    status: 200,
    statusText: 'OK',
  }))
  vi.stubGlobal('fetch', fetchMock)
}

const sampleAudience: Audience = {
  ageRangeMax: 45,
  ageRangeMin: 25,
  description: 'Young professionals',
  gender: 'female',
  id: 'aud-1',
  label: 'My Audience',
}

describe('audiences list', () => {
  let originalColumns: string | undefined
  let storedProfiles: string | undefined

  beforeEach(() => {
    originalColumns = process.env.COLUMNS
    // Render the table wide enough that cell values are not wrapped.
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
    const {error} = await captureOutput(async () => AudiencesList.run([]))
    expect(error?.message).to.contain('No default profile is set')
  })

  it('errors when no hub is assigned to the default profile', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {token: 'abc123'}}})

    const {error} = await captureOutput(async () => AudiencesList.run([]))
    expect(error?.message).to.contain('No hub is assigned')
  })

  it('lists audiences in a table', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockAudiences([sampleAudience])

    const {stdout} = await captureOutput(async () => AudiencesList.run([]))
    expect(stdout).toMatchInlineSnapshot(`
      "
        ┌────────────────────────────┬────────────────────────┬──────────────┬─────────┬─────────┬──────────────────────────────┐
        │             ID             │         Label          │    Gender    │ Min age │ Max age │         Description          │
        ├────────────────────────────┼────────────────────────┼──────────────┼─────────┼─────────┼──────────────────────────────┤
        │ aud-1                      │ My Audience            │ female       │ 25      │ 45      │ Young professionals          │
        └────────────────────────────┴────────────────────────┴──────────────┴─────────┴─────────┴──────────────────────────────┘
      "
    `)
  })

  it('reports when there are no audiences', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockAudiences([])

    const {stdout} = await captureOutput(async () => AudiencesList.run([]))
    expect(stdout).toEqual(`No audiences found.\n`)
  })

  it('passes pagination flags to the API', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockAudiences([sampleAudience])

    await captureOutput(async () => AudiencesList.run(['--first', '10', '--after', 'cursor-1']))

    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
    const [, init] = fetchMock.mock.calls[0] as [string, {body: string}]
    const {variables} = JSON.parse(init.body) as {variables: Record<string, unknown>}
    expect(variables).to.include({after: 'cursor-1', first: 10, hubId: 'hub-123'})
  })

  it('returns the page as JSON', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockAudiences([sampleAudience])

    const {result} = await captureOutput<{audiences: Audience[]}>(async () => AudiencesList.run(['--json']))

    expect(result?.audiences).to.have.length(1)
    expect(result?.audiences[0].id).to.equal('aud-1')
  })
})
