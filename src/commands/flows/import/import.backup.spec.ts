import {captureOutput} from '@oclif/test'
import {appendFileSync} from 'node:fs'
import {mkdir, readdir, readFile, stat, writeFile} from 'node:fs/promises'
import path from 'node:path'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {DependencyImportSummary} from '../../../base-commands/import-base-command.js'

import {confirm} from '../../../lib/prompts.js'
import FlowsImport from './import.command.js'

vi.mock('../../../lib/file-logger.js', () => ({
  FileLogger: {open: vi.fn()},
}))

vi.mock('node:fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs')>()
  return {...actual, appendFileSync: vi.fn()}
})

vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>()
  return {...actual, mkdir: vi.fn(), readdir: vi.fn(), readFile: vi.fn(), stat: vi.fn(), writeFile: vi.fn()}
})

vi.mock('../../../lib/prompts.js', () => ({
  confirm: vi.fn(),
  input: vi.fn(),
}))

const appendFileSyncMock = vi.mocked(appendFileSync)
const mkdirMock = vi.mocked(mkdir)
const readFileMock = vi.mocked(readFile)
const readdirMock = vi.mocked(readdir)
const statMock = vi.mocked(stat)
const writeFileMock = vi.mocked(writeFile)

const hubId = 'hub-123'
const existingFlowId = Buffer.from('ContentFlow:existing').toString('base64')
const existingAudienceId = Buffer.from('ContentGenerationAudience:existing').toString('base64')
const sourceAudienceId = Buffer.from('ContentGenerationAudience:source').toString('base64')

type FlowNode = {
  description: string
  flow: string
  id: string
  label: string
}

type AudienceNode = {
  ageRangeMax: number
  ageRangeMin: number
  gender: string
  id: string
  label: string
}

const existingFlow: FlowNode = {
  description: 'Existing description',
  flow: JSON.stringify({audience: existingAudienceId}),
  id: existingFlowId,
  label: 'Existing flow',
}

const existingAudience: AudienceNode = {
  ageRangeMax: 30,
  ageRangeMin: 18,
  gender: 'all',
  id: existingAudienceId,
  label: 'Existing audience',
}

function mockFetch(): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, init: {body: string}) => {
      const {query} = JSON.parse(init.body) as {query: string}

      if (query.includes('GetContentFlow')) {
        return {
          json: async () => ({data: {node: existingFlow}}),
          ok: true,
          status: 200,
          statusText: 'OK',
        }
      }

      if (query.includes('ListContentFlows')) {
        return {
          json: async () => ({
            data: {
              node: {
                contentFlows: {
                  edges: [{node: existingFlow}],
                  pageInfo: {endCursor: null, hasNextPage: false, hasPreviousPage: false, startCursor: null},
                },
              },
            },
          }),
          ok: true,
          status: 200,
          statusText: 'OK',
        }
      }

      if (query.includes('ListContentGenerationAudiences')) {
        return {
          json: async () => ({
            data: {
              node: {
                contentGenerationAudiences: {
                  edges: [{node: existingAudience}],
                  pageInfo: {endCursor: null, hasNextPage: false, hasPreviousPage: false, startCursor: null},
                },
              },
            },
          }),
          ok: true,
          status: 200,
          statusText: 'OK',
        }
      }

      if (query.includes('UpdateContentGenerationAudience')) {
        return {
          json: async () => ({data: {updateContentGenerationAudience: existingAudience}}),
          ok: true,
          status: 200,
          statusText: 'OK',
        }
      }

      if (query.includes('UpdateContentFlow')) {
        return {
          json: async () => ({data: {updateContentFlow: {id: existingFlowId}}}),
          ok: true,
          status: 200,
          statusText: 'OK',
        }
      }

      return {json: async () => ({data: {}}), ok: true, status: 200, statusText: 'OK'}
    }),
  )
}

describe('flows import backup', () => {
  const home = '/virtual/home'
  const backupDir = '/virtual/backup'
  const dependenciesDir = '/virtual/dependencies'
  const logFile = '/virtual/import.log'
  const files = new Map<string, string>()

  beforeEach(() => {
    vi.clearAllMocks()
    files.clear()
    process.env.HOME = home
    readFileMock.mockImplementation(async (filePath) => {
      const requested = String(filePath)
      if (requested.endsWith('credentials.json')) {
        return JSON.stringify({default: 'dev', profiles: {dev: {hubId, token: 'abc123'}}})
      }

      const content = files.get(requested)
      if (content === undefined) {
        const error = new Error('ENOENT') as Error & {code: string}
        error.code = 'ENOENT'
        throw error
      }

      return content
    })
    const statError = new Error('ENOENT') as Error & {code: string}
    statError.code = 'ENOENT'
    statMock.mockRejectedValue(statError)
    mkdirMock.mockImplementation(async () => {})
    readdirMock.mockResolvedValue([])
    writeFileMock.mockImplementation(async (filePath, data) => {
      files.set(String(filePath), String(data))
    })
    appendFileSyncMock.mockImplementation((filePath, data) => {
      const requested = String(filePath)
      files.set(requested, `${files.get(requested) ?? ''}${String(data)}`)
    })

    files.set(
      path.join(dependenciesDir, 'audiences.jsonl'),
      JSON.stringify({...existingAudience, id: sourceAudienceId, label: 'Existing audience'}),
    )

    vi.mocked(confirm).mockResolvedValue(true)
    mockFetch()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('backs up an overwritten flow and its dependency before mutation', async () => {
    const {result} = await captureOutput<DependencyImportSummary>(async () =>
      FlowsImport.run([
        '--file',
        JSON.stringify({
          description: 'Updated description',
          flow: JSON.stringify({audience: sourceAudienceId}),
          id: 'source-flow',
          label: 'Existing flow',
        }),
        '--with-dependencies',
        '--dependencies-dir',
        dependenciesDir,
        '--log-file',
        logFile,
        '--backup-dir',
        backupDir,
        '--force',
      ]),
    )

    expect(result?.counts.updated).toBe(1)
    expect(result?.dependencies.audience?.updated).toBe(1)

    expect(files.has(path.join(backupDir, 'flows.jsonl'))).toBe(true)
    expect(files.has(path.join(backupDir, 'audiences.jsonl'))).toBe(true)
    expect(JSON.parse(await readFile(path.join(backupDir, 'flows.jsonl'), 'utf8'))).toMatchObject({
      description: 'Existing description',
      id: existingFlowId,
      label: 'Existing flow',
    })
    expect(JSON.parse(await readFile(path.join(backupDir, 'audiences.jsonl'), 'utf8'))).toEqual(existingAudience)
  })
})
