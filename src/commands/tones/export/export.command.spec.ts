import {captureOutput} from '@oclif/test'
import {readFile, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {Tone} from '../../../types/tones.js'

import TonesExport from './export.command.js'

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

function mockTonesPages(
  pages: Array<{pageInfo: {endCursor: null | string; hasNextPage: boolean}; tones: Tone[]}>,
): void {
  let call = 0
  const fetchMock = vi.fn(async () => {
    const page = pages[Math.min(call, pages.length - 1)]
    call += 1
    return {
      json: async () => ({
        data: {
          node: {
            contentGenerationTones: {
              edges: page.tones.map((tone) => ({node: tone})),
              pageInfo: {
                endCursor: page.pageInfo.endCursor,
                hasNextPage: page.pageInfo.hasNextPage,
                hasPreviousPage: false,
                startCursor: null,
              },
            },
          },
        },
      }),
      ok: true,
      status: 200,
      statusText: 'OK',
    }
  })
  vi.stubGlobal('fetch', fetchMock)
}

const sampleTone: Tone = {
  description: 'A friendly, upbeat voice',
  id: 'tone-1',
  label: 'Friendly',
}

const secondTone: Tone = {
  description: 'A formal, professional voice',
  id: 'tone-2',
  label: 'Formal',
}

describe('tones export', () => {
  let storedProfiles: string | undefined

  beforeEach(() => {
    vi.clearAllMocks()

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
    const {error} = await captureOutput(async () => TonesExport.run([]))
    expect(error?.message).to.contain('No default profile is set')
  })

  it('exports all tones as newline-delimited JSON', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockTonesPages([{pageInfo: {endCursor: null, hasNextPage: false}, tones: [sampleTone, secondTone]}])

    const {stdout} = await captureOutput(async () => TonesExport.run([]))
    expect(stdout).toEqual(`${JSON.stringify(sampleTone)}\n${JSON.stringify(secondTone)}\n`)
  })

  it('exports all tones as a JSON array with --format json', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockTonesPages([{pageInfo: {endCursor: null, hasNextPage: false}, tones: [sampleTone]}])

    const {stdout} = await captureOutput(async () => TonesExport.run(['--format', 'json']))
    expect(stdout).toEqual(`${JSON.stringify([sampleTone], null, 2)}\n`)
  })

  it('paginates through every page', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockTonesPages([
      {pageInfo: {endCursor: 'cursor-1', hasNextPage: true}, tones: [sampleTone]},
      {pageInfo: {endCursor: null, hasNextPage: false}, tones: [secondTone]},
    ])

    const {stdout} = await captureOutput(async () => TonesExport.run([]))
    expect(stdout).toEqual(`${JSON.stringify(sampleTone)}\n${JSON.stringify(secondTone)}\n`)

    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('supports --json without --output', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockTonesPages([{pageInfo: {endCursor: null, hasNextPage: false}, tones: [sampleTone, secondTone]}])

    const {error, stdout} = await captureOutput(async () => TonesExport.run(['--json']))

    expect(error).to.equal(undefined)
    expect(JSON.parse(stdout)).to.deep.equal([sampleTone, secondTone])
  })
})
