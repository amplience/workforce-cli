import {captureOutput} from '@oclif/test'
import {readFile, stat} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import ExtensionsInstancesImport from './import.command.js'

vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>()
  return {...actual, mkdir: vi.fn(), readFile: vi.fn(), stat: vi.fn(), writeFile: vi.fn()}
})

vi.mock('../../../../lib/prompts.js', () => ({confirm: vi.fn(), input: vi.fn()}))

const readFileMock = vi.mocked(readFile)
const statMock = vi.mocked(stat)

function jsonResponse(data: unknown): {json: () => Promise<unknown>; ok: boolean; status: number; statusText: string} {
  return {json: async () => ({data}), ok: true, status: 200, statusText: 'OK'}
}

const emptyPageInfo = {endCursor: null, hasNextPage: false, hasPreviousPage: false, startCursor: null}

/** Responds to the instance/extension/release list queries and the create mutations (all empty existing). */
function mockFetch(): ReturnType<typeof vi.fn> {
  const fetchMock = vi.fn(async (_url: string, init: {body: string}) => {
    const {query} = JSON.parse(init.body) as {query: string}

    if (query.includes('ListExtensionInstances')) {
      return jsonResponse({node: {extensionInstances: []}})
    }

    if (query.includes('ListExtensions')) {
      return jsonResponse({node: {extensions: {edges: [], pageInfo: emptyPageInfo}}})
    }

    if (query.includes('ListExtensionReleases')) {
      return jsonResponse({node: {releases: {edges: [], pageInfo: emptyPageInfo}}})
    }

    if (query.includes('CreateExtensionInstance')) {
      return jsonResponse({createExtensionInstance: {id: 'inst-new'}})
    }

    return jsonResponse({})
  })

  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

const noDepsInstances = JSON.stringify({
  env: {},
  extension: {id: 'ext-1'},
  extensionRelease: {id: 'rel-1'},
  label: 'Instance A',
})

describe('extensions instances import', () => {
  let storedProfiles: string | undefined
  let instancesFileContent: string

  beforeEach(() => {
    vi.clearAllMocks()
    instancesFileContent = noDepsInstances

    readFileMock.mockImplementation(async (path) => {
      const name = String(path)
      if (name.endsWith('credentials.json')) {
        if (storedProfiles === undefined) {
          const error = new Error('ENOENT') as Error & {code: string}
          error.code = 'ENOENT'
          throw error
        }

        return storedProfiles
      }

      if (name.includes('extension-releases')) {
        return JSON.stringify({extension: {id: 'ext-src'}, label: 'Release A'})
      }

      if (name.includes('extensions')) {
        return JSON.stringify({id: 'ext-src', label: 'Extension A'})
      }

      if (name.includes('deps')) {
        const error = new Error('ENOENT') as Error & {code: string}
        error.code = 'ENOENT'
        throw error
      }

      return instancesFileContent
    })

    statMock.mockResolvedValue({isFile: () => true} as Awaited<ReturnType<typeof stat>>)
  })

  afterEach(() => {
    vi.clearAllMocks()
    vi.unstubAllGlobals()
    storedProfiles = undefined
  })

  const setProfile = (): void => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
  }

  it('errors when no default profile is set', async () => {
    const {error} = await captureOutput(async () => ExtensionsInstancesImport.run(['--file', './export.jsonl']))
    expect(error?.message).to.contain('No default profile is set')
  })

  it('creates new instances matched by label', async () => {
    setProfile()
    const fetchMock = mockFetch()

    const {stdout} = await captureOutput(async () =>
      ExtensionsInstancesImport.run(['--file', './export.jsonl', '--force']),
    )

    expect(stdout).to.contain('1 created, 0 updated, 0 skipped, 0 failed')
    const mutations = fetchMock.mock.calls.map(([, init]) => JSON.parse((init as {body: string}).body).query as string)
    expect(mutations.some((q) => q.includes('CreateExtensionInstance'))).toEqual(true)
  })

  it('errors when --with-dependencies is used without --dependencies-dir non-interactively', async () => {
    setProfile()
    mockFetch()

    const {error} = await captureOutput(async () =>
      ExtensionsInstancesImport.run(['--file', './export.jsonl', '--with-dependencies']),
    )
    expect(error?.message).to.contain('--dependencies-dir flag is required')
  })

  it('reads extension and release dependency stages with --with-dependencies (dry run)', async () => {
    setProfile()
    instancesFileContent = JSON.stringify({
      env: {},
      extension: {cmsHub: {id: 'src-hub', userPermissions: ['READ']}, id: 'ext-src'},
      extensionRelease: {id: 'rel-src'},
      label: 'Instance A',
    })
    const fetchMock = mockFetch()

    const {stdout} = await captureOutput(async () =>
      ExtensionsInstancesImport.run([
        '--file',
        './import-instances.jsonl',
        '--with-dependencies',
        '--dependencies-dir',
        './deps',
        '--dry-run',
      ]),
    )

    expect(stdout).to.contain('Import summary (dry run)')
    expect(stdout).to.contain('extension')
    expect(stdout).to.contain('extension-release')
    const mutations = fetchMock.mock.calls.map(([, init]) => JSON.parse((init as {body: string}).body).query as string)
    expect(mutations.some((q) => q.includes('Create') || q.includes('Update'))).toEqual(false)
  })
})
