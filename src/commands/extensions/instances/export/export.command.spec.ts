import {captureOutput} from '@oclif/test'
import {readFile, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {ExportedExtensionInstance} from '../../../../types/extensions.js'

import ExtensionsInstancesExport from './export.command.js'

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

function makeInstance(id: string): ExportedExtensionInstance {
  return {
    cmsHub: {id: 'hub-123', label: 'My Hub', name: 'my-hub'},
    createdBy: {email: 'user@example.com', id: 'user-1', name: 'User One'},
    createdDate: '2026-01-01T00:00:00.000Z',
    description: null,
    env: {ENDPOINT: 'https://example.com'},
    extension: {
      cmsHub: {id: 'source-hub-1', userPermissions: ['READ']},
      createdDate: '2025-01-01T00:00:00.000Z',
      description: 'An extension',
      icon: null,
      id: 'ext-1',
      label: 'My Extension',
      updatedDate: '2025-06-01T00:00:00.000Z',
      url: null,
      visibility: 'PUBLIC',
    },
    extensionRelease: {
      createdDate: '2025-06-01T00:00:00.000Z',
      deprecated: false,
      draft: false,
      envSchema: {properties: {ENDPOINT: {type: 'string'}}},
      id: 'rel-1',
      label: 'v1.0.0',
      latest: true,
      releaseNotes: null,
      updatedDate: '2025-06-01T00:00:00.000Z',
    },
    id,
    label: `Instance ${id}`,
    organization: {id: 'org-1', label: 'My Org', name: 'my-org'},
    updatedDate: '2026-01-02T00:00:00.000Z',
  }
}

/** Stub fetch for the two-query pattern: list + one detail per instance. */
function mockInstances(instances: ExportedExtensionInstance[]): ReturnType<typeof vi.fn> {
  const fetchMock = vi.fn()

  // Query 1 — shallow list
  fetchMock.mockResolvedValueOnce({
    json: async () => ({
      data: {
        node: {
          extensionInstances: instances.map((inst) => ({
            extension: {
              cmsHub: {id: 'source-hub', userPermissions: ['READ']},
              id: inst.extension.id,
              visibility: inst.extension.visibility,
            },
            extensionRelease: {id: inst.extensionRelease.id},
            id: inst.id,
          })),
        },
      },
    }),
    ok: true,
    status: 200,
    statusText: 'OK',
  })

  // Query 2 — one per instance
  for (const inst of instances) {
    fetchMock.mockResolvedValueOnce({
      json: async () => ({data: {extensionInstance: inst}}),
      ok: true,
      status: 200,
      statusText: 'OK',
    })
  }

  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

describe('extensions instances export', () => {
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
    const {error} = await captureOutput(async () => ExtensionsInstancesExport.run([]))
    expect(error?.message).to.contain('No default profile is set')
  })

  it('errors when no hub is assigned to the default profile', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {token: 'abc123'}}})

    const {error} = await captureOutput(async () => ExtensionsInstancesExport.run([]))
    expect(error?.message).to.contain('No hub is assigned')
  })

  it('outputs newline-delimited JSON by default', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockInstances([makeInstance('inst-1'), makeInstance('inst-2')])

    const {stdout} = await captureOutput(async () => ExtensionsInstancesExport.run([]))

    const lines = stdout.trimEnd().split('\n')
    expect(lines).to.have.length(2)
    expect((JSON.parse(lines[0]) as ExportedExtensionInstance).id).to.equal('inst-1')
    expect((JSON.parse(lines[1]) as ExportedExtensionInstance).id).to.equal('inst-2')
  })

  it('outputs a JSON array with --output json', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockInstances([makeInstance('inst-1'), makeInstance('inst-2')])

    const {stdout} = await captureOutput(async () => ExtensionsInstancesExport.run(['--output', 'json']))

    const parsed = JSON.parse(stdout) as ExportedExtensionInstance[]
    expect(parsed.map((i) => i.id)).to.deep.equal(['inst-1', 'inst-2'])
  })

  it('returns structured data for --json', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockInstances([makeInstance('inst-1')])

    const {result} = await captureOutput<ExportedExtensionInstance[]>(async () =>
      ExtensionsInstancesExport.run(['--json']),
    )

    expect(result).toHaveLength(1)
    expect(result?.[0].id).to.equal('inst-1')
  })

  it('outputs an empty string when there are no instances', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockInstances([])

    const {stdout} = await captureOutput(async () => ExtensionsInstancesExport.run([]))

    expect(stdout.trim()).to.equal('')
  })

  it('passes the hub id to the list query', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-abc', token: 'abc123'}}})
    const fetchMock = mockInstances([])

    await captureOutput(async () => ExtensionsInstancesExport.run([]))

    const [, firstInit] = fetchMock.mock.calls[0] as [string, {body: string}]
    const {variables} = JSON.parse(firstInit.body) as {variables: Record<string, unknown>}
    expect(variables).to.include({hubId: 'hub-abc'})
  })

  it('errors when --with-dependencies is set without --dependencies-outdir non-interactively', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})

    const {error} = await captureOutput(async () => ExtensionsInstancesExport.run(['--with-dependencies']))
    expect(error?.message).to.contain('--dependencies-outdir flag is required')
  })
})
