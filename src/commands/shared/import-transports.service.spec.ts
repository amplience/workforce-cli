import {readFile} from 'node:fs/promises'
import {join} from 'node:path'
import {beforeEach, describe, expect, it, vi} from 'vitest'

import {
  disableContentGenerationModel,
  enableContentGenerationModel,
  fetchContentGenerationModels,
} from '../ai-models/ai-models.service.js'
import {createAudience, fetchAllAudiences} from '../audiences/audiences.service.js'
import {createExtensionRelease, updateExtensionRelease} from '../extensions/releases/releases.service.js'
import {createContentFlow, setContentFlowStatus, updateContentFlow} from '../flows/flows.service.js'
import {buildAllStages, buildDependencyStages, buildImporter} from './import-transports.service.js'

vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>()
  return {...actual, readFile: vi.fn()}
})

vi.mock('../ai-models/ai-models.service.js', () => ({
  disableContentGenerationModel: vi.fn(),
  enableContentGenerationModel: vi.fn(),
  fetchContentGenerationModels: vi.fn(async () => []),
}))

vi.mock('../audiences/audiences.service.js', () => ({
  createAudience: vi.fn(async () => ({
    ageRangeMax: 0,
    ageRangeMin: 0,
    description: null,
    gender: 'all',
    id: 'aud-1',
    label: 'A',
  })),
  fetchAllAudiences: vi.fn(async () => []),
  updateAudience: vi.fn(async () => ({
    ageRangeMax: 0,
    ageRangeMin: 0,
    description: null,
    gender: 'all',
    id: 'aud-1',
    label: 'A',
  })),
}))

vi.mock('../brands/brands.service.js', () => ({
  createBrand: vi.fn(async () => ({id: 'brand-1', label: 'B', values: []})),
  fetchBrands: vi.fn(async () => []),
  updateBrand: vi.fn(async () => ({id: 'brand-1', label: 'B', values: []})),
}))

vi.mock('../custom-templates/custom-templates.service.js', () => ({
  createCustomTemplate: vi.fn(async () => ({id: 'ct-1', label: 'T'})),
  fetchCustomTemplates: vi.fn(async () => []),
  updateCustomTemplate: vi.fn(async () => ({id: 'ct-1', label: 'T'})),
}))

vi.mock('../extensions/extensions.service.js', () => ({
  createExtension: vi.fn(async () => ({id: 'ext-1', label: 'E'})),
  listAllExtensions: vi.fn(async () => []),
  updateExtension: vi.fn(async () => ({id: 'ext-1', label: 'E'})),
}))

vi.mock('../extensions/instances/instances.service.js', () => ({
  createExtensionInstance: vi.fn(async () => ({extension: {id: 'ext-1'}, id: 'inst-1', label: 'I'})),
  fetchExtensionInstances: vi.fn(async () => []),
  updateExtensionInstance: vi.fn(async () => ({extension: {id: 'ext-1'}, id: 'inst-1', label: 'I'})),
}))

vi.mock('../extensions/releases/releases.service.js', () => ({
  createExtensionRelease: vi.fn(async () => ({extension: {id: 'ext-1'}, id: 'rel-1', label: 'v1'})),
  listReleases: vi.fn(async () => []),
  updateExtensionRelease: vi.fn(async () => ({extension: {id: 'ext-1'}, id: 'rel-1', label: 'v1'})),
}))

vi.mock('../flows/flows.service.js', () => ({
  createContentFlow: vi.fn(async () => ({flow: '{}', id: 'flow-1', label: 'F'})),
  fetchAllContentFlows: vi.fn(async () => []),
  setContentFlowStatus: vi.fn(async () => true),
  updateContentFlow: vi.fn(async () => ({flow: '{}', id: 'flow-1', label: 'F'})),
}))

vi.mock('../tones/tones.service.js', () => ({
  createContentGenerationTone: vi.fn(async () => ({description: '', id: 'tone-1', label: 'T'})),
  fetchAllContentGenerationTones: vi.fn(async () => []),
  updateContentGenerationTone: vi.fn(async () => ({description: '', id: 'tone-1', label: 'T'})),
}))

vi.mock('../webhooks/webhooks.service.js', () => ({
  createWebhookListener: vi.fn(async () => ({id: 'wh-1', label: 'W'})),
  fetchAllWebhookListeners: vi.fn(async () => []),
  updateWebhookListener: vi.fn(async () => ({id: 'wh-1', label: 'W'})),
}))

const readFileMock = vi.mocked(readFile)
const enableModelMock = vi.mocked(enableContentGenerationModel)
const disableModelMock = vi.mocked(disableContentGenerationModel)
const fetchModelsMock = vi.mocked(fetchContentGenerationModels)
const fetchAudiencesMock = vi.mocked(fetchAllAudiences)
const createAudienceMock = vi.mocked(createAudience)
const createContentFlowMock = vi.mocked(createContentFlow)
const updateContentFlowMock = vi.mocked(updateContentFlow)
const setContentFlowStatusMock = vi.mocked(setContentFlowStatus)
const createExtensionReleaseMock = vi.mocked(createExtensionRelease)
const updateExtensionReleaseMock = vi.mocked(updateExtensionRelease)

function enoent(): NodeJS.ErrnoException {
  return Object.assign(new Error('ENOENT: no such file'), {code: 'ENOENT'})
}

describe('import-transports service', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('buildImporter', () => {
    it('returns an importer with the correct kind for every entity type', () => {
      const kinds = [
        'ai-model',
        'audience',
        'brand',
        'custom-template',
        'extension',
        'extension-instance',
        'extension-release',
        'flow',
        'tone',
        'webhook',
      ] as const
      for (const kind of kinds) {
        expect(buildImporter(kind, 'tok', 'hub-1').kind).toEqual(kind)
      }
    })

    it('ai-model: calls fetchContentGenerationModels(token, hubId) for list()', async () => {
      const {transport} = buildImporter('ai-model', 'tok', 'hub-1')
      await transport.list()
      expect(fetchModelsMock).toHaveBeenCalledWith('tok', 'hub-1')
    })

    it('ai-model: calls enableContentGenerationModel when update is called with enabled: true', async () => {
      const {transport} = buildImporter('ai-model', 'tok', 'hub-1')
      await transport.update({enabled: true, hubId: 'hub-1', id: 'm1'})
      expect(enableModelMock).toHaveBeenCalledWith('tok', 'hub-1', 'm1')
      expect(disableModelMock).not.toHaveBeenCalled()
    })

    it('ai-model: calls disableContentGenerationModel when update is called with enabled: false', async () => {
      const {transport} = buildImporter('ai-model', 'tok', 'hub-1')
      await transport.update({enabled: false, hubId: 'hub-1', id: 'm1'})
      expect(disableModelMock).toHaveBeenCalledWith('tok', 'hub-1', 'm1')
      expect(enableModelMock).not.toHaveBeenCalled()
    })

    it('ai-model: throws when create() is called', () => {
      const {transport} = buildImporter('ai-model', 'tok', 'hub-1')
      const callCreate = () => transport.create(undefined as never)
      expect(callCreate).toThrow('AI models cannot be created')
    })

    it('audience: calls fetchAllAudiences(token, hubId) for list()', async () => {
      const {transport} = buildImporter('audience', 'tok', 'hub-1')
      await transport.list()
      expect(fetchAudiencesMock).toHaveBeenCalledWith('tok', 'hub-1')
    })

    it('audience: calls createAudience(token, input) for create()', async () => {
      const {transport} = buildImporter('audience', 'tok', 'hub-1')
      const input = {ageRangeMax: 34, ageRangeMin: 18, cmsHubId: 'hub-1', gender: 'all', label: 'Young Adults'}
      await transport.create(input)
      expect(createAudienceMock).toHaveBeenCalledWith('tok', input)
    })

    it('extension-release: returns [] for list() without calling any service', async () => {
      const {transport} = buildImporter('extension-release', 'tok', 'hub-1')
      const result = await transport.list()
      expect(result).toEqual([])
    })

    it('extension-release: does not follow up create() with an update when deprecated is not set', async () => {
      const {transport} = buildImporter('extension-release', 'tok', 'hub-1')
      await transport.create({extensionId: 'ext-1', label: 'v1', sourceFiles: []})
      expect(updateExtensionReleaseMock).not.toHaveBeenCalled()
    })

    it('extension-release: follows up create() with an update to set deprecated (the create mutation cannot set it)', async () => {
      createExtensionReleaseMock.mockResolvedValueOnce({extension: {id: 'ext-1'}, id: 'rel-new', label: 'v1'} as never)
      const {transport} = buildImporter('extension-release', 'tok', 'hub-1')
      await transport.create({deprecated: true, extensionId: 'ext-1', label: 'v1', sourceFiles: []})
      expect(updateExtensionReleaseMock).toHaveBeenCalledWith('tok', {deprecated: true, id: 'rel-new'})
    })

    it('extension-release: passes deprecated straight through on update()', async () => {
      const {transport} = buildImporter('extension-release', 'tok', 'hub-1')
      await transport.update({deprecated: true, id: 'rel-1', label: 'v1'})
      expect(updateExtensionReleaseMock).toHaveBeenCalledWith('tok', {deprecated: true, id: 'rel-1', label: 'v1'})
    })

    it('flow: sets the status after create() when a status is provided', async () => {
      createContentFlowMock.mockResolvedValueOnce({flow: '{}', id: 'flow-new', label: 'F'} as never)
      const {transport} = buildImporter('flow', 'tok', 'hub-1')
      await transport.create({cmsHubId: 'hub-1', description: 'd', flow: '{}', label: 'F', status: 'ENABLED'})
      expect(setContentFlowStatusMock).toHaveBeenCalledWith('tok', 'flow-new', 'ENABLED')
    })

    it('flow: sets the status after update() when a status is provided', async () => {
      updateContentFlowMock.mockResolvedValueOnce({flow: '{}', id: 'flow-1', label: 'F'} as never)
      const {transport} = buildImporter('flow', 'tok', 'hub-1')
      await transport.update({description: 'd', flow: '{}', id: 'flow-1', label: 'F', status: 'DISABLED'})
      expect(setContentFlowStatusMock).toHaveBeenCalledWith('tok', 'flow-1', 'DISABLED')
    })

    it('flow: does not set the status when none is provided', async () => {
      const {transport} = buildImporter('flow', 'tok', 'hub-1')
      await transport.create({cmsHubId: 'hub-1', description: 'd', flow: '{}', label: 'F'})
      await transport.update({description: 'd', flow: '{}', id: 'flow-1', label: 'F'})
      expect(setContentFlowStatusMock).not.toHaveBeenCalled()
    })
  })

  describe('buildDependencyStages', () => {
    it('returns an empty array when no dependency files exist', async () => {
      readFileMock.mockRejectedValue(enoent())
      const stages = await buildDependencyStages('tok', 'hub-1', '/test-dir', {seeds: []})
      expect(stages).toEqual([])
    })

    it('tries .jsonl before .json and uses the .jsonl file when found', async () => {
      const toneId = Buffer.from('ContentGenerationTone:t1').toString('base64')
      readFileMock.mockImplementation(async (path) => {
        if (String(path).endsWith('tones.jsonl')) return JSON.stringify({id: toneId, label: 'Formal'})
        throw enoent()
      })

      const stages = await buildDependencyStages('tok', 'hub-1', '/test-dir', {seeds: [{id: toneId, kind: 'tone'}]})

      expect(stages).toHaveLength(1)
      expect(stages[0].def.kind).toEqual('tone')
      const readCalls = readFileMock.mock.calls.map(([p]) => String(p))
      expect(readCalls.some((p) => p.endsWith('tones.json'))).toBe(false)
    })

    it('falls back to .json when the .jsonl file is absent', async () => {
      const toneId = Buffer.from('ContentGenerationTone:t1').toString('base64')
      readFileMock.mockImplementation(async (path) => {
        if (String(path).endsWith('tones.json')) return JSON.stringify([{id: toneId, label: 'Formal'}])
        throw enoent()
      })

      const stages = await buildDependencyStages('tok', 'hub-1', '/test-dir', {seeds: [{id: toneId, kind: 'tone'}]})

      expect(stages).toHaveLength(1)
      expect(stages[0].def.kind).toEqual('tone')
    })

    it('propagates non-ENOENT errors from readFile', async () => {
      const permissionError = Object.assign(new Error('EACCES: permission denied'), {code: 'EACCES'})
      readFileMock.mockRejectedValue(permissionError)

      await expect(buildDependencyStages('tok', 'hub-1', '/test-dir', {seeds: []})).rejects.toThrow('EACCES')
    })

    it('returns stages in dependency order when multiple files are present', async () => {
      const toneId = Buffer.from('ContentGenerationTone:t1').toString('base64')
      const extId = Buffer.from('Extension:ext1').toString('base64')
      const modelId = Buffer.from('ContentGenerationModel:m1').toString('base64')

      readFileMock.mockImplementation(async (path) => {
        const p = String(path)
        if (p.endsWith('tones.jsonl')) return JSON.stringify({id: toneId, label: 'Formal'})
        if (p.endsWith('extensions.jsonl')) return JSON.stringify({id: extId, label: 'My Ext'})
        if (p.endsWith('ai-models.jsonl')) return JSON.stringify({enabled: true, id: modelId, label: 'Model'})
        throw enoent()
      })

      const seeds = [
        {id: toneId, kind: 'tone' as const},
        {id: extId, kind: 'extension' as const},
        {id: modelId, kind: 'ai-model' as const},
      ]
      const stages = await buildDependencyStages('tok', 'hub-1', '/test-dir', {seeds})

      expect(stages.map((s) => s.def.kind)).toEqual(['ai-model', 'extension', 'tone'])
    })

    it('prunes items that are not referenced by the seeds', async () => {
      const toneId1 = Buffer.from('ContentGenerationTone:t1').toString('base64')
      const toneId2 = Buffer.from('ContentGenerationTone:t2').toString('base64')
      const content = [
        {id: toneId1, label: 'Formal'},
        {id: toneId2, label: 'Casual'},
      ]
        .map((t) => JSON.stringify(t))
        .join('\n')

      readFileMock.mockImplementation(async (path) => {
        if (String(path).endsWith('tones.jsonl')) return content
        throw enoent()
      })

      const stages = await buildDependencyStages('tok', 'hub-1', '/test-dir', {seeds: [{id: toneId1, kind: 'tone'}]})

      expect(stages).toHaveLength(1)
      expect(stages[0].items.map((item) => (item as {id: string}).id)).toEqual([toneId1])
    })

    it('reads the extension-instance file to compute global extension IDs regardless of seeds', async () => {
      readFileMock.mockRejectedValue(enoent())

      await buildDependencyStages('tok', 'hub-1', '/test-dir', {seeds: []})

      const readCalls = readFileMock.mock.calls.map(([p]) => String(p))
      expect(readCalls.some((p) => p.endsWith('extension-instances.jsonl'))).toBe(true)
    })

    it('passes global extension IDs (from instances without READ) to the extension-release importer', async () => {
      const globalExtId = Buffer.from('Extension:global').toString('base64')
      const relId = Buffer.from('ExtensionRelease:rel1').toString('base64')

      // Instance file: the extension lacks READ permission → it is globally managed
      const instanceLine = JSON.stringify({
        extension: {cmsHub: {userPermissions: []}, id: globalExtId},
        extensionRelease: {id: relId},
        label: 'Instance',
      })
      // Release file: belongs to the globally managed extension
      const releaseLine = JSON.stringify({extension: {id: globalExtId}, id: relId, label: 'v1'})

      readFileMock.mockImplementation(async (path) => {
        const p = String(path)
        if (p.endsWith('extension-instances.jsonl')) return instanceLine
        if (p.endsWith('extension-releases.jsonl')) return releaseLine
        throw enoent()
      })

      const seeds = [{id: relId, kind: 'extension-release' as const}]
      const stages = await buildDependencyStages('tok', 'hub-1', '/test-dir', {seeds})
      const releaseStage = stages.find((s) => s.def.kind === 'extension-release')
      expect(releaseStage).toBeDefined()

      // The extension-release importer received globalExtensionIds containing
      // globalExtId. A release whose extension is in that set is reused, not
      // updated. Verify by calling decide() directly on the stage's definition.
      const {def} = releaseStage!
      const [item] = releaseStage!.items as Array<{extension: {id: string}; id?: string; label: string}>
      const existingRelease = {extension: {id: globalExtId}, id: 'rel-existing', label: 'v1'} as never
      const decision = def.decide!(item as never, existingRelease, {
        get: () => existingRelease,
        isAmbiguous: () => false,
      })

      expect(decision.kind).toEqual('reuse')
    })

    it('applies transformContents to a dependency file before parsing it', async () => {
      const toneId = Buffer.from('ContentGenerationTone:t1').toString('base64')
      readFileMock.mockImplementation(async (path) => {
        if (String(path).endsWith('tones.jsonl')) {
          return JSON.stringify({id: toneId, label: '{{PLACEHOLDER}}'})
        }

        throw enoent()
      })

      const stages = await buildDependencyStages('tok', 'hub-1', '/test-dir', {
        seeds: [{id: toneId, kind: 'tone'}],
        transformContents: (contents) => contents.replace('{{PLACEHOLDER}}', 'Formal'),
      })

      const [item] = stages[0].items as Array<{label: string}>
      expect(item.label).toEqual('Formal')
    })

    it('calls transformContents with the entity kind and file path of each dependency file', async () => {
      const toneId = Buffer.from('ContentGenerationTone:t1').toString('base64')
      readFileMock.mockImplementation(async (path) => {
        if (String(path).endsWith('tones.jsonl')) return JSON.stringify({id: toneId, label: 'Formal'})
        throw enoent()
      })

      const transformContents = vi.fn((contents: string) => contents)
      await buildDependencyStages('tok', 'hub-1', '/test-dir', {
        seeds: [{id: toneId, kind: 'tone'}],
        transformContents,
      })

      expect(transformContents).toHaveBeenCalledWith(JSON.stringify({id: toneId, label: 'Formal'}), {
        entityKind: 'tone',
        extension: 'jsonl',
        path: join('/', 'test-dir', 'tones'),
      })
    })
  })

  describe('buildAllStages', () => {
    it('returns an empty array when no per-kind files exist', async () => {
      readFileMock.mockRejectedValue(enoent())
      const stages = await buildAllStages('tok', 'hub-1', '/test-dir')
      expect(stages).toEqual([])
    })

    it('keeps every item from a file, even when nothing references it', async () => {
      const toneId1 = Buffer.from('ContentGenerationTone:t1').toString('base64')
      const toneId2 = Buffer.from('ContentGenerationTone:t2').toString('base64')
      const content = [
        {id: toneId1, label: 'Formal'},
        {id: toneId2, label: 'Casual'},
      ]
        .map((t) => JSON.stringify(t))
        .join('\n')

      readFileMock.mockImplementation(async (path) => {
        if (String(path).endsWith('tones.jsonl')) return content
        throw enoent()
      })

      const stages = await buildAllStages('tok', 'hub-1', '/test-dir')

      expect(stages).toHaveLength(1)
      expect(stages[0].items.map((item) => (item as {id: string}).id)).toEqual([toneId1, toneId2])
    })

    it('returns stages in dependency order when multiple files are present', async () => {
      const toneId = Buffer.from('ContentGenerationTone:t1').toString('base64')
      const extId = Buffer.from('Extension:ext1').toString('base64')
      const modelId = Buffer.from('ContentGenerationModel:m1').toString('base64')

      readFileMock.mockImplementation(async (path) => {
        const p = String(path)
        if (p.endsWith('tones.jsonl')) return JSON.stringify({id: toneId, label: 'Formal'})
        if (p.endsWith('extensions.jsonl')) return JSON.stringify({id: extId, label: 'My Ext'})
        if (p.endsWith('ai-models.jsonl')) return JSON.stringify({enabled: true, id: modelId, label: 'Model'})
        throw enoent()
      })

      const stages = await buildAllStages('tok', 'hub-1', '/test-dir')

      expect(stages.map((s) => s.def.kind)).toEqual(['ai-model', 'extension', 'tone'])
    })

    it('applies transformContents to each file before parsing it', async () => {
      const toneId = Buffer.from('ContentGenerationTone:t1').toString('base64')
      readFileMock.mockImplementation(async (path) => {
        if (String(path).endsWith('tones.jsonl')) {
          return JSON.stringify({id: toneId, label: '{{PLACEHOLDER}}'})
        }

        throw enoent()
      })

      const stages = await buildAllStages('tok', 'hub-1', '/test-dir', {
        transformContents: (contents) => contents.replace('{{PLACEHOLDER}}', 'Formal'),
      })

      const [item] = stages[0].items as Array<{label: string}>
      expect(item.label).toEqual('Formal')
    })
  })
})
