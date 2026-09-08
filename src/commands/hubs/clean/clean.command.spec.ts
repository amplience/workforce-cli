import {captureOutput} from '@oclif/test'
import {readFileSync} from 'node:fs'
import {mkdtemp, readFile, rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {EntityKind} from '../../../lib/dependencies/entity-kinds.js'
import type {DependencyCollection} from '../../../lib/dependencies/resolve-dependencies.js'
import type {HubCleanSummary} from './clean.command.js'

import {input} from '../../../lib/prompts.js'
import {enableContentGenerationModel} from '../../ai-models/ai-models.service.js'
import {fetchHubName} from '../../profiles/profiles.service.js'
import {fetchEntireHub} from '../../shared/dependencies.service.js'
import HubsClean from './clean.command.js'
import {deleteEntity} from './clean.service.js'

vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>()
  return {
    ...actual,
    readFile: vi.fn(),
  }
})

vi.mock('../../../lib/prompts.js', () => ({
  confirm: vi.fn(),
  input: vi.fn(),
}))

vi.mock('../../shared/dependencies.service.js', async (o) => ({
  ...(await o<typeof import('../../shared/dependencies.service.js')>()),
  fetchEntireHub: vi.fn(),
}))

vi.mock('../../profiles/profiles.service.js', async (o) => ({
  ...(await o<typeof import('../../profiles/profiles.service.js')>()),
  fetchHubName: vi.fn(),
}))

vi.mock('../../ai-models/ai-models.service.js', async (o) => ({
  ...(await o<typeof import('../../ai-models/ai-models.service.js')>()),
  enableContentGenerationModel: vi.fn(),
}))

vi.mock('./clean.service.js', async (o) => ({
  ...(await o<typeof import('./clean.service.js')>()),
  deleteEntity: vi.fn(),
}))

const readFileMock = vi.mocked(readFile)
const inputMock = vi.mocked(input)
const fetchEntireHubMock = vi.mocked(fetchEntireHub)
const fetchHubNameMock = vi.mocked(fetchHubName)
const deleteEntityMock = vi.mocked(deleteEntity)
const enableMock = vi.mocked(enableContentGenerationModel)

/** A hub collection from a map of kind to `[id, entity]` entries. */
function collectionOf(entries: Partial<Record<EntityKind, Array<[string, unknown]>>>): DependencyCollection {
  const collection: DependencyCollection = new Map()
  for (const [kind, items] of Object.entries(entries)) {
    collection.set(kind as EntityKind, new Map(items))
  }

  return collection
}

describe('hubs clean', () => {
  let storedProfiles: string | undefined

  beforeEach(() => {
    vi.clearAllMocks()

    readFileMock.mockImplementation(async () => {
      if (storedProfiles === undefined) {
        throw Object.assign(new Error('ENOENT'), {code: 'ENOENT'})
      }

      return storedProfiles
    })

    fetchHubNameMock.mockResolvedValue('my-hub')
    fetchEntireHubMock.mockResolvedValue(new Map())
    deleteEntityMock.mockResolvedValue(true)
    enableMock.mockResolvedValue(true)
  })

  afterEach(() => {
    vi.clearAllMocks()
    storedProfiles = undefined
  })

  const withProfile = (): void => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
  }

  it('errors when no default profile is set', async () => {
    const {error} = await captureOutput(async () => HubsClean.run(['--confirm', 'CLEAN my-hub', '--no-backup']))
    expect(error?.message).to.contain('No default profile is set')
  })

  it('deletes hub-owned entities when the confirmation phrase matches', async () => {
    withProfile()
    fetchEntireHubMock.mockResolvedValue(collectionOf({flow: [['flow-1', {id: 'flow-1', label: 'Flow'}]]}))

    const {result} = await captureOutput<HubCleanSummary>(async () =>
      HubsClean.run(['--confirm', 'CLEAN my-hub', '--no-backup', '--json']),
    )

    expect(result?.total).to.equal(1)
    expect(result?.deleted.flow).to.equal(1)
    expect(result?.backupDir).to.equal(undefined)
    expect(deleteEntityMock).toHaveBeenCalledWith('abc123', 'flow', 'flow-1')
    expect(inputMock).not.toHaveBeenCalled()
  })

  it('appends the clean actions to --log-file', async () => {
    withProfile()
    fetchEntireHubMock.mockResolvedValue(collectionOf({flow: [['flow-1', {id: 'flow-1', label: 'Flow'}]]}))

    const logDir = await mkdtemp(path.join(tmpdir(), 'hubs-clean-'))
    const logFile = path.join(logDir, 'clean.log')

    try {
      await captureOutput(async () =>
        HubsClean.run(['--confirm', 'CLEAN my-hub', '--no-backup', '--log-file', logFile]),
      )

      const contents = readFileSync(logFile, 'utf8')
      expect(contents).toContain('clean hub "my-hub"')
      expect(contents).toContain('Deleted flow "Flow"')
    } finally {
      await rm(logDir, {force: true, recursive: true})
    }
  })

  it('reports each failed deletion with its reason', async () => {
    withProfile()
    fetchEntireHubMock.mockResolvedValue(collectionOf({flow: [['flow-1', {id: 'flow-1', label: 'Flow'}]]}))
    deleteEntityMock.mockRejectedValue(new Error('boom'))

    const {result, stderr} = await captureOutput<HubCleanSummary>(async () =>
      HubsClean.run(['--confirm', 'CLEAN my-hub', '--no-backup']),
    )

    expect(result?.failed).toEqual([{error: 'boom', id: 'flow-1', kind: 'flow', label: 'Flow'}])
    expect(stderr).to.contain('Failed to delete flow "Flow": boom')
  })

  it('re-enables disabled AI models without deleting them', async () => {
    withProfile()
    fetchEntireHubMock.mockResolvedValue(
      collectionOf({'ai-model': [['m-1', {enabled: false, id: 'm-1', label: 'Model'}]]}),
    )

    const {result} = await captureOutput<HubCleanSummary>(async () =>
      HubsClean.run(['--confirm', 'CLEAN my-hub', '--no-backup', '--json']),
    )

    expect(result?.enabled).to.equal(1)
    expect(result?.total).to.equal(0)
    expect(enableMock).toHaveBeenCalledWith('abc123', 'hub-123', 'm-1')
    expect(deleteEntityMock).not.toHaveBeenCalled()
  })

  it('aborts without deleting when the confirmation phrase does not match', async () => {
    withProfile()
    fetchEntireHubMock.mockResolvedValue(collectionOf({flow: [['flow-1', {id: 'flow-1', label: 'Flow'}]]}))

    const {error, stderr} = await captureOutput(async () => HubsClean.run(['--confirm', 'CLEAN wrong', '--no-backup']))

    expect(stderr).to.contain('did not match')
    expect(error?.oclif?.exit).to.equal(130)
    expect(deleteEntityMock).not.toHaveBeenCalled()
  })

  it('errors in a non-interactive environment when --confirm is omitted', async () => {
    withProfile()
    fetchEntireHubMock.mockResolvedValue(collectionOf({flow: [['flow-1', {id: 'flow-1', label: 'Flow'}]]}))

    const {error} = await captureOutput(async () => HubsClean.run(['--no-backup']))

    expect(error?.message).to.contain('Refusing to clean without confirmation')
    expect(deleteEntityMock).not.toHaveBeenCalled()
  })

  it('does nothing when the hub has no removable entities', async () => {
    withProfile()

    const {result, stderr} = await captureOutput<HubCleanSummary>(async () =>
      HubsClean.run(['--confirm', 'CLEAN my-hub', '--no-backup']),
    )

    expect(result?.total).to.equal(0)
    expect(stderr).to.contain('no removable entities')
    expect(deleteEntityMock).not.toHaveBeenCalled()
  })
})
