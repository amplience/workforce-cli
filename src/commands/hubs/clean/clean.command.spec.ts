import {captureOutput} from '@oclif/test'
import {readFileSync} from 'node:fs'
import {mkdir, readdir, readFile, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {DependencyCollection} from '../../../lib/dependencies/resolve-dependencies.js'
import type {HubCleanSummary} from './clean.presenter.js'

import {getDefaultLogFilePath} from '../../../lib/file-logger.js'
import {input} from '../../../lib/prompts.js'
import {enableContentGenerationModel} from '../../ai-models/ai-models.service.js'
import {fetchHubName} from '../../profiles/profiles.service.js'
import {fetchEntireHub} from '../../shared/dependencies.service.js'
import HubsClean from './clean.command.js'
import {deleteEntity} from './clean.service.js'

vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>()
  return {...actual, mkdir: vi.fn(), readdir: vi.fn(), readFile: vi.fn(), writeFile: vi.fn()}
})

vi.mock('../../shared/dependencies.service.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../shared/dependencies.service.js')>()),
  fetchEntireHub: vi.fn(),
}))

vi.mock('../../profiles/profiles.service.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../profiles/profiles.service.js')>()),
  fetchHubName: vi.fn(),
}))

vi.mock('../../ai-models/ai-models.service.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../ai-models/ai-models.service.js')>()),
  enableContentGenerationModel: vi.fn(),
}))

vi.mock('./clean.service.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./clean.service.js')>()),
  deleteEntity: vi.fn(async () => true),
}))

vi.mock('../../../lib/prompts.js', () => ({input: vi.fn()}))

const mkdirMock = vi.mocked(mkdir)
const readdirMock = vi.mocked(readdir)
const readFileMock = vi.mocked(readFile)
const writeFileMock = vi.mocked(writeFile)
const fetchEntireHubMock = vi.mocked(fetchEntireHub)
const fetchHubNameMock = vi.mocked(fetchHubName)
const enableContentGenerationModelMock = vi.mocked(enableContentGenerationModel)
const deleteEntityMock = vi.mocked(deleteEntity)
const inputMock = vi.mocked(input)

const LOG_FILE = '/tmp/workforce-cli-hubs-clean-test.log'

function enoent(): Error & {code: string} {
  return Object.assign(new Error('ENOENT'), {code: 'ENOENT'})
}

/** A hub with one entity of every deletable kind, a global extension+release, and a mix of ai-models. */
function fullHubCollection(): DependencyCollection {
  const collection: DependencyCollection = new Map()
  collection.set('flow', new Map([['flow-1', {id: 'flow-1', label: 'Flow One', status: 'ENABLED'}]]))
  collection.set(
    'extension',
    new Map([
      ['ext-global', {cmsHub: {id: 'other-hub'}, id: 'ext-global', label: 'Global Extension'}],
      ['ext-owned', {cmsHub: {id: 'hub-123'}, id: 'ext-owned', label: 'Owned Extension'}],
    ]),
  )
  collection.set(
    'extension-release',
    new Map([
      ['rel-global', {extension: {id: 'ext-global'}, id: 'rel-global', label: 'Global Release'}],
      ['rel-owned', {extension: {id: 'ext-owned'}, id: 'rel-owned', label: 'Owned Release'}],
    ]),
  )
  collection.set('extension-instance', new Map([['inst-1', {id: 'inst-1', label: 'Instance One'}]]))
  collection.set('webhook', new Map([['hook-1', {id: 'hook-1', label: 'Webhook One'}]]))
  collection.set(
    'custom-template',
    new Map([
      ['tmpl-1', {cmsHub: {id: 'hub-123'}, id: 'tmpl-1', label: 'Template One'}],
      ['tmpl-public', {cmsHub: null, id: 'tmpl-public', label: 'Public Template'}],
    ]),
  )
  collection.set('brand', new Map([['brand-1', {id: 'brand-1', label: 'Brand One'}]]))
  collection.set('tone', new Map([['tone-1', {id: 'tone-1', label: 'Tone One'}]]))
  collection.set('audience', new Map([['aud-1', {id: 'aud-1', label: 'Audience One'}]]))
  collection.set(
    'ai-model',
    new Map([
      ['model-disabled', {enabled: false, id: 'model-disabled', label: 'Disabled Model'}],
      ['model-enabled', {enabled: true, id: 'model-enabled', label: 'Enabled Model'}],
    ]),
  )

  return collection
}

describe('hubs clean', () => {
  let storedProfiles: string | undefined

  beforeEach(() => {
    // eslint-disable-next-line unicorn/no-useless-undefined
    mkdirMock.mockResolvedValue(undefined)
    readdirMock.mockRejectedValue(enoent())
    writeFileMock.mockResolvedValue()

    readFileMock.mockImplementation(async () => {
      if (storedProfiles === undefined) {
        throw enoent()
      }

      return storedProfiles
    })

    fetchHubNameMock.mockResolvedValue('My Hub')
    enableContentGenerationModelMock.mockResolvedValue(true)
    deleteEntityMock.mockResolvedValue(true)
  })

  afterEach(() => {
    vi.clearAllMocks()
    storedProfiles = undefined
  })

  const withProfile = (): void => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
  }

  it('errors when no default profile is set', async () => {
    fetchEntireHubMock.mockResolvedValue(new Map())

    const {error} = await captureOutput(async () => HubsClean.run(['--log-file', LOG_FILE]))
    expect(error?.message).to.contain('No default profile is set')
  })

  it('reports the hub is already clean when there is nothing to remove or enable', async () => {
    withProfile()
    fetchEntireHubMock.mockResolvedValue(new Map())

    const {result, stderr} = await captureOutput<HubCleanSummary>(async () => HubsClean.run(['--log-file', LOG_FILE]))

    expect(stderr).to.contain('Hub "My Hub" is already clean')
    expect(result).toEqual({entities: {}, hubId: 'hub-123', hubName: 'My Hub', total: 0})
    expect(deleteEntityMock).not.toHaveBeenCalled()
    expect(enableContentGenerationModelMock).not.toHaveBeenCalled()
  })

  it('backs up releases owned by a to-be-deleted extension, but never deletes or reports them individually', async () => {
    withProfile()
    fetchEntireHubMock.mockResolvedValue(fullHubCollection())

    const {result} = await captureOutput<HubCleanSummary>(async () =>
      HubsClean.run(['--confirm', 'My Hub', '--log-file', LOG_FILE]),
    )

    expect(deleteEntityMock.mock.calls.some((call) => (call[1] as string) === 'extension-release')).toEqual(false)
    expect(result?.entities['extension-release']).toEqual(undefined)
    expect(result?.backup?.snapshots['extension-release']).toEqual(1)
  })

  it('logs to the default log file when --log-file is omitted', async () => {
    withProfile()
    fetchEntireHubMock.mockResolvedValue(fullHubCollection())

    await captureOutput(async () => HubsClean.run(['--confirm', 'My Hub']))

    expect(readFileSync(getDefaultLogFilePath('dev', 'hubsclean'), 'utf8')).toContain('clean hub "My Hub"')
  })

  it('aborts without deleting anything when the confirmation phrase does not match', async () => {
    withProfile()
    fetchEntireHubMock.mockResolvedValue(fullHubCollection())

    const {stderr} = await captureOutput(async () => HubsClean.run(['--confirm', 'Wrong Hub', '--log-file', LOG_FILE]))

    expect(stderr).to.contain('Confirmation phrase did not match')
    expect(deleteEntityMock).not.toHaveBeenCalled()
  })

  it('prompts for the phrase interactively when --confirm is not given on a TTY', async () => {
    withProfile()
    fetchEntireHubMock.mockResolvedValue(fullHubCollection())
    inputMock.mockResolvedValue('My Hub')
    const previousIsTty = process.stderr.isTTY
    process.stderr.isTTY = true

    try {
      await captureOutput(async () => HubsClean.run(['--log-file', LOG_FILE]))
    } finally {
      process.stderr.isTTY = previousIsTty
    }

    expect(inputMock).toHaveBeenCalledExactlyOnceWith({message: 'Are you sure? Type "My Hub" to confirm'})
    expect(deleteEntityMock).toHaveBeenCalled()
  })

  it('deletes every hub-owned entity, preserves global ones, and enables disabled ai-models', async () => {
    withProfile()
    fetchEntireHubMock.mockResolvedValue(fullHubCollection())

    const {result} = await captureOutput<HubCleanSummary>(async () =>
      HubsClean.run(['--confirm', 'My Hub', '--log-file', LOG_FILE]),
    )

    expect(deleteEntityMock).toHaveBeenCalledWith('abc123', 'flow', expect.objectContaining({id: 'flow-1'}))
    expect(deleteEntityMock).toHaveBeenCalledWith('abc123', 'extension', expect.objectContaining({id: 'ext-owned'}))
    expect(deleteEntityMock).not.toHaveBeenCalledWith(
      'abc123',
      'extension',
      expect.objectContaining({id: 'ext-global'}),
    )

    expect(deleteEntityMock).toHaveBeenCalledWith('abc123', 'custom-template', expect.objectContaining({id: 'tmpl-1'}))
    expect(deleteEntityMock).not.toHaveBeenCalledWith(
      'abc123',
      'custom-template',
      expect.objectContaining({id: 'tmpl-public'}),
    )

    expect(enableContentGenerationModelMock).toHaveBeenCalledExactlyOnceWith('abc123', 'hub-123', 'model-disabled')

    expect(result?.total).toEqual(8)
    expect(result?.entities.flow).toEqual({created: 0, deleted: 1, failed: 0, skipped: 0, updated: 0})
    expect(result?.entities.extension).toEqual({created: 0, deleted: 1, failed: 0, skipped: 0, updated: 0})
    expect(result?.entities['ai-model']).toEqual({created: 0, deleted: 0, failed: 0, skipped: 1, updated: 1})
    expect(result?.backup).to.not.equal(undefined)
  })

  it('skips the backup when --no-backup is passed', async () => {
    withProfile()
    fetchEntireHubMock.mockResolvedValue(fullHubCollection())

    const {result} = await captureOutput<HubCleanSummary>(async () =>
      HubsClean.run(['--confirm', 'My Hub', '--log-file', LOG_FILE, '--no-backup']),
    )

    expect(result?.backup).toEqual(undefined)
  })
})
