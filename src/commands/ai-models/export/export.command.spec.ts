import {captureOutput} from '@oclif/test'
import {readFile, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {AIModel} from '../../../types/ai-models.js'

import AIModelsExport from './export.command.js'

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

const secondModel: AIModel = {
  description: 'A high-quality model',
  enabled: false,
  id: 'model-2',
  inputModalities: {image: false},
  label: 'Quality Model',
  lifecycle: {retirementDate: null, stage: 'GA'},
  outputModalities: {structuredOutputs: {supported: false}, text: {supported: true}},
  provider: {imageFile: null, label: 'Amplience'},
}

describe('ai-models export', () => {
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
    const {error} = await captureOutput(async () => AIModelsExport.run([]))
    expect(error?.message).to.contain('No default profile is set')
  })

  it('exports all models in full as newline-delimited JSON', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockModels([sampleModel, secondModel])

    const {stdout} = await captureOutput(async () => AIModelsExport.run([]))
    expect(stdout).toMatchInlineSnapshot(`
      "{"description":"A fast general-purpose model","id":"model-1","inputModalities":{"image":true},"label":"Fast Model","lifecycle":{"retirementDate":null,"stage":"GA"},"outputModalities":{"structuredOutputs":{"supported":true},"text":{"supported":true}},"provider":{"imageFile":null,"label":"Amplience"},"enabled":true}
      {"description":"A high-quality model","id":"model-2","inputModalities":{"image":false},"label":"Quality Model","lifecycle":{"retirementDate":null,"stage":"GA"},"outputModalities":{"structuredOutputs":{"supported":false},"text":{"supported":true}},"provider":{"imageFile":null,"label":"Amplience"},"enabled":false}
      "
    `)
  })

  it('exports all model configurations as a JSON array with --format json', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockModels([sampleModel, secondModel])

    const {stdout} = await captureOutput(async () => AIModelsExport.run(['--format', 'json']))
    expect(stdout).toMatchInlineSnapshot(`
      "[
        {
          "description": "A fast general-purpose model",
          "id": "model-1",
          "inputModalities": {
            "image": true
          },
          "label": "Fast Model",
          "lifecycle": {
            "retirementDate": null,
            "stage": "GA"
          },
          "outputModalities": {
            "structuredOutputs": {
              "supported": true
            },
            "text": {
              "supported": true
            }
          },
          "provider": {
            "imageFile": null,
            "label": "Amplience"
          },
          "enabled": true
        },
        {
          "description": "A high-quality model",
          "id": "model-2",
          "inputModalities": {
            "image": false
          },
          "label": "Quality Model",
          "lifecycle": {
            "retirementDate": null,
            "stage": "GA"
          },
          "outputModalities": {
            "structuredOutputs": {
              "supported": false
            },
            "text": {
              "supported": true
            }
          },
          "provider": {
            "imageFile": null,
            "label": "Amplience"
          },
          "enabled": false
        }
      ]
      "
    `)
  })

  it('supports --json without --output', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockModels([sampleModel, secondModel])

    const {error, stdout} = await captureOutput(async () => AIModelsExport.run(['--json']))

    expect(error).to.equal(undefined)
    expect(JSON.parse(stdout)).to.deep.equal([sampleModel, secondModel])
  })
})
