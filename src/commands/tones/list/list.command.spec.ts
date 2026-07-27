import {captureOutput} from '@oclif/test'
import {readFile, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {PageInfo, Tone} from '../../../types/tones.js'

import TonesList from './list.command.js'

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

function mockTones(tones: Tone[], pageInfo?: Partial<PageInfo>): void {
  const fetchMock = vi.fn(async () => ({
    json: async () => ({
      data: {
        node: {
          contentGenerationTones: {
            edges: tones.map((tone) => ({node: tone})),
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

const sampleTone: Tone = {
  description: 'A friendly, upbeat voice',
  id: 'tone-1',
  label: 'Friendly',
}

describe('tones list', () => {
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
    const {error} = await captureOutput(async () => TonesList.run([]))
    expect(error?.message).to.contain('No default profile is set')
  })

  it('errors when no hub is assigned to the default profile', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {token: 'abc123'}}})

    const {error} = await captureOutput(async () => TonesList.run([]))
    expect(error?.message).to.contain('No hub is assigned')
  })

  it('lists tones in a table', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockTones([sampleTone])

    const {stdout} = await captureOutput(async () => TonesList.run(['--first', '10']))
    expect(stdout).toMatchInlineSnapshot(`
      "
        ┌────────────────────────────┬────────────────────────┬────────────────────────────────────────┐
        │             ID             │         Label          │              Description               │
        ├────────────────────────────┼────────────────────────┼────────────────────────────────────────┤
        │ tone-1                     │ Friendly               │ A friendly, upbeat voice               │
        └────────────────────────────┴────────────────────────┴────────────────────────────────────────┘
      "
    `)
  })

  it('reports when there are no tones', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockTones([])

    const {stdout} = await captureOutput(async () => TonesList.run(['--first', '10']))
    expect(stdout).to.contain('No tones of voice found.')
  })
})
