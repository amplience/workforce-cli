import {captureOutput} from '@oclif/test'
import {readdir, readFile, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {ExtensionRelease} from '../../../../types/extensions.js'

import ExtensionsReleasesExport from './export.command.js'

vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>()
  return {
    ...actual,
    mkdir: vi.fn(),
    readdir: vi.fn(),
    readFile: vi.fn(),
    writeFile: vi.fn(),
  }
})

const readdirMock = vi.mocked(readdir)
const readFileMock = vi.mocked(readFile)
const writeFileMock = vi.mocked(writeFile)

function jsonResponse(body: unknown) {
  return {json: async () => body, ok: true, status: 200, statusText: 'OK'}
}

function enoent(): NodeJS.ErrnoException {
  const error = new Error('ENOENT') as NodeJS.ErrnoException
  error.code = 'ENOENT'
  return error
}

function globalId(kind: string, key: string): string {
  return Buffer.from(`${kind}:${key}`).toString('base64')
}

function makeExtension(id: string, label: string): Record<string, unknown> {
  return {
    cmsHub: {id: 'hub-123'},
    createdDate: '2025-01-01T00:00:00.000Z',
    description: 'An extension',
    icon: null,
    id,
    label,
    organization: {id: 'org-1'},
    updatedDate: '2025-06-01T00:00:00.000Z',
    url: 'https://example.com',
    visibility: 'PRIVATE',
  }
}

function makeReleaseDetail(id: string, extensionId: string, overrides: Record<string, unknown> = {}): ExtensionRelease {
  return {
    actions: [],
    createdDate: '2026-01-01T00:00:00.000Z',
    deprecated: false,
    draft: true,
    envSchema: {},
    extension: {cmsHub: {id: 'hub-123', userPermissions: ['READ']}, id: extensionId} as unknown as {id: string},
    id,
    label: 'v1.0.0',
    latest: true,
    releaseNotes: null,
    sourceFiles: [{content: 'export default {}', path: 'index.js'}],
    updatedDate: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

/**
 * Stub `fetch` so listing extensions, listing an extension's releases, fetching
 * a release by id (plus its source files) and fetching a single extension all
 * resolve from the given fixtures.
 */
function mockFetch(options: {
  extensions: Array<Record<string, unknown>>
  releaseDetails: Record<string, ExtensionRelease>
  releaseSummariesByExtension: Record<string, Array<Record<string, unknown>>>
}): ReturnType<typeof vi.fn> {
  const fetchMock = vi.fn(async (_url: string, init: {body: string}) => {
    const {query, variables} = JSON.parse(init.body) as {query: string; variables: Record<string, unknown>}

    if (query.includes('query ListExtensions(')) {
      return jsonResponse({
        data: {
          node: {
            extensions: {
              edges: options.extensions.map((extension) => ({node: extension})),
              pageInfo: {endCursor: null, hasNextPage: false, hasPreviousPage: false, startCursor: null},
            },
          },
        },
      })
    }

    if (query.includes('query ListExtensionReleases(')) {
      const releases = options.releaseSummariesByExtension[variables.extensionId as string] ?? []
      return jsonResponse({
        data: {
          node: {
            releases: {
              edges: releases.map((release) => ({node: release})),
              pageInfo: {endCursor: null, hasNextPage: false, hasPreviousPage: false, startCursor: null},
            },
          },
        },
      })
    }

    if (query.includes('query GetExtensionReleaseSourceFiles(')) {
      const detail = options.releaseDetails[variables.id as string]
      return jsonResponse({data: {node: {sourceFiles: detail?.sourceFiles ?? []}}})
    }

    if (query.includes('query GetExtensionRelease(')) {
      return jsonResponse({data: {node: options.releaseDetails[variables.id as string] ?? null}})
    }

    if (query.includes('query GetExtension(')) {
      const extension = options.extensions.find((candidate) => candidate.id === variables.id)
      return jsonResponse({data: {node: extension ?? null}})
    }

    return jsonResponse({data: {}})
  })

  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

describe('extensions releases export', () => {
  let storedProfiles: string | undefined

  beforeEach(() => {
    readFileMock.mockImplementation(async () => {
      if (storedProfiles === undefined) {
        throw enoent()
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
    const {error} = await captureOutput(async () => ExtensionsReleasesExport.run([]))
    expect(error?.message).to.contain('No default profile is set')
  })

  it('errors when no hub is assigned to the default profile', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {token: 'abc123'}}})

    const {error} = await captureOutput(async () => ExtensionsReleasesExport.run([]))
    expect(error?.message).to.contain('No hub is assigned')
  })

  it('outputs newline-delimited JSON by default', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    const extId = globalId('Extension', 'ext-1')
    const relId = globalId('ExtensionRelease', 'rel-1')
    mockFetch({
      extensions: [makeExtension(extId, 'My Extension')],
      releaseDetails: {[relId]: makeReleaseDetail(relId, extId)},
      releaseSummariesByExtension: {[extId]: [{extension: {id: extId}, id: relId}]},
    })

    const {stdout} = await captureOutput(async () => ExtensionsReleasesExport.run([]))

    const lines = stdout.trimEnd().split('\n')
    expect(lines).to.have.length(1)
    expect((JSON.parse(lines[0]) as ExtensionRelease).id).to.equal(relId)
  })

  it('outputs a JSON array with --format json', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    const extId = globalId('Extension', 'ext-1')
    const relId = globalId('ExtensionRelease', 'rel-1')
    mockFetch({
      extensions: [makeExtension(extId, 'My Extension')],
      releaseDetails: {[relId]: makeReleaseDetail(relId, extId)},
      releaseSummariesByExtension: {[extId]: [{extension: {id: extId}, id: relId}]},
    })

    const {stdout} = await captureOutput(async () => ExtensionsReleasesExport.run(['--format', 'json']))

    const parsed = JSON.parse(stdout) as ExtensionRelease[]
    expect(parsed.map((release) => release.id)).to.deep.equal([relId])
  })

  it('returns structured data for --json', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    const extId = globalId('Extension', 'ext-1')
    const relId = globalId('ExtensionRelease', 'rel-1')
    mockFetch({
      extensions: [makeExtension(extId, 'My Extension')],
      releaseDetails: {[relId]: makeReleaseDetail(relId, extId)},
      releaseSummariesByExtension: {[extId]: [{extension: {id: extId}, id: relId}]},
    })

    const {result} = await captureOutput<ExtensionRelease[]>(async () => ExtensionsReleasesExport.run(['--json']))

    expect(result).toHaveLength(1)
    expect(result?.[0].id).to.equal(relId)
  })

  it('outputs an empty string when the hub has no extensions', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockFetch({extensions: [], releaseDetails: {}, releaseSummariesByExtension: {}})

    const {stdout} = await captureOutput(async () => ExtensionsReleasesExport.run([]))

    expect(stdout.trim()).to.equal('')
  })

  it('collects releases across every extension on the hub', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    const ext1 = globalId('Extension', 'ext-1')
    const ext2 = globalId('Extension', 'ext-2')
    const rel1 = globalId('ExtensionRelease', 'rel-1')
    const rel2 = globalId('ExtensionRelease', 'rel-2')
    mockFetch({
      extensions: [makeExtension(ext1, 'Extension One'), makeExtension(ext2, 'Extension Two')],
      releaseDetails: {[rel1]: makeReleaseDetail(rel1, ext1), [rel2]: makeReleaseDetail(rel2, ext2)},
      releaseSummariesByExtension: {
        [ext1]: [{extension: {id: ext1}, id: rel1}],
        [ext2]: [{extension: {id: ext2}, id: rel2}],
      },
    })

    const {stdout} = await captureOutput(async () => ExtensionsReleasesExport.run([]))

    const ids = stdout
      .trimEnd()
      .split('\n')
      .map((line) => (JSON.parse(line) as ExtensionRelease).id)
    expect(ids).to.have.members([rel1, rel2])
  })

  it('errors when --with-dependencies is set without --dependencies-outdir non-interactively', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    const original = process.stderr.isTTY
    Object.defineProperty(process.stderr, 'isTTY', {configurable: true, value: false})

    try {
      const {error} = await captureOutput(async () => ExtensionsReleasesExport.run(['--with-dependencies']))
      expect(error?.message).to.contain('--dependencies-outdir flag is required')
    } finally {
      Object.defineProperty(process.stderr, 'isTTY', {configurable: true, value: original})
    }
  })

  it('writes the parent extension to --dependencies-outdir with --with-dependencies', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    readdirMock.mockRejectedValue(enoent())

    const extId = globalId('Extension', 'ext-1')
    const relId = globalId('ExtensionRelease', 'rel-1')
    mockFetch({
      extensions: [makeExtension(extId, 'My Extension')],
      releaseDetails: {[relId]: makeReleaseDetail(relId, extId)},
      releaseSummariesByExtension: {[extId]: [{extension: {id: extId}, id: relId}]},
    })

    const {stdout} = await captureOutput(async () =>
      ExtensionsReleasesExport.run(['--with-dependencies', '--dependencies-outdir', './deps']),
    )

    expect((JSON.parse(stdout.trimEnd().split('\n')[0]) as ExtensionRelease).id).to.equal(relId)

    const extensionWrite = writeFileMock.mock.calls.find(([path]) => String(path).endsWith('extensions.jsonl'))
    expect(extensionWrite).toBeDefined()
    expect(String(extensionWrite?.[1])).to.contain(extId)
  })
})
