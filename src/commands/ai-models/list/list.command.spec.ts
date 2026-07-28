import {captureOutput} from '@oclif/test'
import {readFile, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {AIModel} from '../../../types/ai-models.js'

import AIModelsList from './list.command.js'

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

function mockModels(models: AIModel[]): void {
  const fetchMock = vi.fn(async () => ({
    json: async () => ({
      data: {
        node: {
          contentGenerationModels: models.map(({enabled, ...model}) => ({enabled, model})),
        },
      },
    }),
    ok: true,
    status: 200,
    statusText: 'OK',
  }))
  vi.stubGlobal('fetch', fetchMock)
}

const sampleModel: AIModel = {
  description: 'A fast general-purpose model',
  enabled: true,
  id: 'model-1',
  inputModalities: {image: true},
  label: 'Fast Model',
  lifecycle: {retirementDate: null, stage: 'GA'},
  outputModalities: {structuredOutputs: {supported: true}, text: {supported: true}},
  provider: {imageFile: null, label: 'Amplience'},
}

describe('ai-models list', () => {
  let storedProfiles: string | undefined

  beforeEach(() => {
    vi.clearAllMocks()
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
    vi.clearAllMocks()
    vi.unstubAllGlobals()
    storedProfiles = undefined
  })

  it('errors when no default profile is set', async () => {
    const {error} = await captureOutput(async () => AIModelsList.run([]))
    expect(error?.message).to.contain('No default profile is set')
  })

  it('lists AI models', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockModels([sampleModel])

    const {stdout} = await captureOutput(async () => AIModelsList.run([]))
    expect(stdout).toMatchInlineSnapshot(`
      "
        ┌────────────────────────────┬────────────────────────┬────────────────┬────────────┬─────────┐
        │             ID             │         Label          │    Provider    │   Stage    │ Enabled │
        ├────────────────────────────┼────────────────────────┼────────────────┼────────────┼─────────┤
        │ model-1                    │ Fast Model             │ Amplience      │ GA         │ Yes     │
        └────────────────────────────┴────────────────────────┴────────────────┴────────────┴─────────┘
      "
    `)
  })

  it('reports when there are no AI models', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockModels([])

    const {stdout} = await captureOutput(async () => AIModelsList.run([]))
    expect(stdout).to.contain('No AI models found.')
  })
})
