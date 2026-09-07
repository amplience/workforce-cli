import {beforeEach, describe, expect, it, vi} from 'vitest'

import {fetchContentGenerationModels} from '../ai-models/ai-models.service.js'
import {fetchAllAudiences} from '../audiences/audiences.service.js'
import {fetchBrandsForExport} from '../brands/export/export.service.js'
import {fetchCustomTemplatesForExport} from '../custom-templates/export/export.service.js'
import {listAllExtensions} from '../extensions/extensions.service.js'
import {fetchExtensionInstancesForExport} from '../extensions/instances/export/export.service.js'
import {fetchExtensionRelease} from '../extensions/releases/get/get.service.js'
import {listReleases} from '../extensions/releases/releases.service.js'
import {fetchAllContentFlows} from '../flows/flows.service.js'
import {fetchAllContentGenerationTones} from '../tones/tones.service.js'
import {fetchAllWebhookListenersForExport} from '../webhooks/webhooks.service.js'
import {fetchEntireHub} from './dependencies.service.js'

vi.mock('../ai-models/ai-models.service.js', async (o) => ({
  ...(await o()),
  fetchContentGenerationModels: vi.fn(async () => []),
}))
vi.mock('../audiences/audiences.service.js', async (o) => ({...(await o()), fetchAllAudiences: vi.fn(async () => [])}))
vi.mock('../brands/export/export.service.js', async (o) => ({
  ...(await o()),
  fetchBrandsForExport: vi.fn(async () => []),
}))
vi.mock('../custom-templates/export/export.service.js', async (o) => ({
  ...(await o()),
  fetchCustomTemplatesForExport: vi.fn(async () => []),
}))
vi.mock('../extensions/extensions.service.js', async (o) => ({
  ...(await o()),
  listAllExtensions: vi.fn(async () => []),
}))
vi.mock('../extensions/instances/export/export.service.js', async (o) => ({
  ...(await o()),
  fetchExtensionInstancesForExport: vi.fn(async () => []),
}))
vi.mock('../extensions/releases/get/get.service.js', async (o) => ({...(await o()), fetchExtensionRelease: vi.fn()}))
vi.mock('../extensions/releases/releases.service.js', async (o) => ({
  ...(await o()),
  listReleases: vi.fn(async () => []),
}))
vi.mock('../flows/flows.service.js', async (o) => ({...(await o()), fetchAllContentFlows: vi.fn(async () => [])}))
vi.mock('../tones/tones.service.js', async (o) => ({
  ...(await o()),
  fetchAllContentGenerationTones: vi.fn(async () => []),
}))
vi.mock('../webhooks/webhooks.service.js', async (o) => ({
  ...(await o()),
  fetchAllWebhookListenersForExport: vi.fn(async () => []),
}))

const fetchModelsMock = vi.mocked(fetchContentGenerationModels)
const fetchAudiencesMock = vi.mocked(fetchAllAudiences)
const fetchBrandsMock = vi.mocked(fetchBrandsForExport)
const fetchTemplatesMock = vi.mocked(fetchCustomTemplatesForExport)
const listExtensionsMock = vi.mocked(listAllExtensions)
const fetchInstancesMock = vi.mocked(fetchExtensionInstancesForExport)
const fetchReleaseMock = vi.mocked(fetchExtensionRelease)
const listReleasesMock = vi.mocked(listReleases)
const fetchFlowsMock = vi.mocked(fetchAllContentFlows)
const fetchTonesMock = vi.mocked(fetchAllContentGenerationTones)
const fetchWebhooksMock = vi.mocked(fetchAllWebhookListenersForExport)

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const anyItem = (overrides: Record<string, unknown>): any => overrides

describe('fetchEntireHub', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('fetches every entity kind with the token and hubId', async () => {
    await fetchEntireHub('tok', 'hub-1')

    for (const mock of [
      fetchModelsMock,
      fetchAudiencesMock,
      fetchBrandsMock,
      fetchTemplatesMock,
      listExtensionsMock,
      fetchInstancesMock,
      fetchFlowsMock,
      fetchTonesMock,
      fetchWebhooksMock,
    ]) {
      expect(mock).toHaveBeenCalledWith('tok', 'hub-1')
    }
  })

  it('groups the results into a collection keyed by kind then id', async () => {
    fetchAudiencesMock.mockResolvedValue([anyItem({id: 'aud-1', label: 'Adults'})])
    fetchFlowsMock.mockResolvedValue([anyItem({flow: '{}', id: 'flow-1', label: 'Flow'})])

    const collection = await fetchEntireHub('tok', 'hub-1')

    expect(collection.get('audience')?.get('aud-1')).toEqual({id: 'aud-1', label: 'Adults'})
    expect(collection.get('flow')?.get('flow-1')).toEqual({flow: '{}', id: 'flow-1', label: 'Flow'})
  })

  it('exports AI models as their per-hub {id, label, enabled} configuration', async () => {
    fetchModelsMock.mockResolvedValue([
      anyItem({description: 'A model', enabled: false, id: 'model-1', label: 'Claude', provider: {label: 'x'}}),
    ])

    const collection = await fetchEntireHub('tok', 'hub-1')

    expect(collection.get('ai-model')?.get('model-1')).toEqual({enabled: false, id: 'model-1', label: 'Claude'})
  })

  it('enumerates every release of every extension, fetching each by id for its source files', async () => {
    listExtensionsMock.mockResolvedValue([anyItem({id: 'ext-1'}), anyItem({id: 'ext-2'})])
    listReleasesMock.mockImplementation(async (_token, extensionId) =>
      extensionId === 'ext-1' ? [anyItem({id: 'rel-1'})] : [anyItem({id: 'rel-2'})],
    )
    fetchReleaseMock.mockImplementation(async (_token, id) =>
      anyItem({extension: {id: 'ext-x'}, id, sourceFiles: [{content: 'x', path: 'a.js'}]}),
    )

    const collection = await fetchEntireHub('tok', 'hub-1')

    expect(listReleasesMock).toHaveBeenCalledWith('tok', 'ext-1')
    expect(listReleasesMock).toHaveBeenCalledWith('tok', 'ext-2')
    expect(fetchReleaseMock).toHaveBeenCalledWith('tok', 'rel-1')
    expect(fetchReleaseMock).toHaveBeenCalledWith('tok', 'rel-2')
    expect([...(collection.get('extension-release')?.keys() ?? [])]).toEqual(['rel-1', 'rel-2'])
  })

  it('skips a release that can no longer be fetched by id', async () => {
    listExtensionsMock.mockResolvedValue([anyItem({id: 'ext-1'})])
    listReleasesMock.mockResolvedValue([anyItem({id: 'rel-1'}), anyItem({id: 'rel-2'})])
    fetchReleaseMock.mockImplementation(async (_token, id) => (id === 'rel-1' ? anyItem({id}) : undefined))

    const collection = await fetchEntireHub('tok', 'hub-1')

    expect([...(collection.get('extension-release')?.keys() ?? [])]).toEqual(['rel-1'])
  })

  it('reports progress before each kind', async () => {
    const onProgress = vi.fn()

    await fetchEntireHub('tok', 'hub-1', onProgress)

    expect(onProgress).toHaveBeenCalledWith('Fetching AI models...')
    expect(onProgress).toHaveBeenCalledWith('Fetching flows...')
  })
})
