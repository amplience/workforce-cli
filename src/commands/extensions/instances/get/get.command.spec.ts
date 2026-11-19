import {captureOutput} from '@oclif/test'
import {readFile, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {ExtensionInstance} from '../../../../types/extensions.js'

import {input} from '../../../../lib/prompts.js'
import ExtensionsInstancesGet from './get.command.js'

vi.mock('../../../../lib/prompts.js', () => ({
  input: vi.fn(),
}))

const inputMock = vi.mocked(input)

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

function mockInstance(instance: ExtensionInstance | null): void {
  const fetchMock = vi.fn(async () => ({
    json: async () => ({
      data: {
        node: instance,
      },
    }),
    ok: true,
    status: 200,
    statusText: 'OK',
  }))
  vi.stubGlobal('fetch', fetchMock)
}

const sampleInstance: ExtensionInstance = {
  cmsHub: {id: 'hub-123', label: 'My Hub', name: 'my-hub'},
  createdBy: {id: 'user-1'},
  createdDate: '2024-01-01T00:00:00Z',
  description: 'An example instance',
  env: {key: 'value'},
  extension: {cmsHub: {id: 'hub-123', userPermissions: ['READ']}, id: 'ext-1', label: 'My Extension'},
  extensionRelease: {
    envSchema: {properties: {apiKey: {writeOnly: true}, key: {}}, type: 'object'},
    id: 'rel-1',
    label: 'v1.0.0',
  },
  id: 'inst-1',
  label: 'My instance',
  organization: {id: 'org-1', label: 'My Org', name: 'my-org'},
  updatedDate: '2024-01-02T00:00:00Z',
}

describe('extensions instances get', () => {
  let storedProfiles: string | undefined

  beforeEach(() => {
    // Render the table wide enough that cell values are not wrapped.
    vi.stubEnv('COLUMNS', '200')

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
    vi.unstubAllEnvs()
    vi.clearAllMocks()
    vi.unstubAllGlobals()
    storedProfiles = undefined
  })

  it('errors when no default profile is set', async () => {
    const {error} = await captureOutput(async () => ExtensionsInstancesGet.run(['--id', 'inst-1']))
    expect(error?.message).to.contain('No default profile is set')
  })

  it('gets an instance and renders it', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockInstance(sampleInstance)

    const {stdout} = await captureOutput(async () => ExtensionsInstancesGet.run(['--id', 'inst-1']))
    expect(stdout).toMatchInlineSnapshot(`
      "
        ┌────────────────────┬──────────────────────┐
        │ Extension Instance │                      │
        ├────────────────────┼──────────────────────┤
        │ ID                 │ inst-1               │
        ├────────────────────┼──────────────────────┤
        │ Extension          │ ext-1                │
        ├────────────────────┼──────────────────────┤
        │ Extension Release  │ rel-1                │
        ├────────────────────┼──────────────────────┤
        │ Label              │ My instance          │
        ├────────────────────┼──────────────────────┤
        │ Description        │ An example instance  │
        ├────────────────────┼──────────────────────┤
        │ Created By         │ user-1               │
        ├────────────────────┼──────────────────────┤
        │ Hub                │ hub-123              │
        ├────────────────────┼──────────────────────┤
        │ Organization       │ org-1                │
        ├────────────────────┼──────────────────────┤
        │ Created            │ 2024-01-01T00:00:00Z │
        ├────────────────────┼──────────────────────┤
        │ Updated            │ 2024-01-02T00:00:00Z │
        └────────────────────┴──────────────────────┘
      "
    `)

    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
    const [, init] = fetchMock.mock.calls[0] as [string, {body: string}]
    const {variables} = JSON.parse(init.body) as {variables: Record<string, unknown>}
    expect(variables).to.include({id: 'inst-1'})
  })

  it('errors when no instance matches the id', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockInstance(null)

    const {error} = await captureOutput(async () => ExtensionsInstancesGet.run(['--id', 'missing']))
    expect(error?.message).to.contain('No extension instance found with id "missing"')
  })

  it('returns the instance in the export shape without secret placeholders', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockInstance(sampleInstance)

    const {result} = await captureOutput<ExtensionInstance>(async () =>
      ExtensionsInstancesGet.run(['--id', 'inst-1', '--json']),
    )

    expect(result?.id).to.equal('inst-1')
    expect(result?.label).to.equal('My instance')
    expect(result?.extension.id).to.equal('ext-1')
    expect(result?.env).to.deep.equal({key: 'value'})
    expect(result?.extensionRelease.label).to.equal('v1.0.0')
  })

  it('prompts for the id when no --id flag is provided', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockInstance(sampleInstance)
    inputMock.mockResolvedValueOnce('inst-1')

    await captureOutput(async () => ExtensionsInstancesGet.run([]))

    expect(inputMock).toHaveBeenCalledWith({message: 'Extension instance ID'})
  })
})
