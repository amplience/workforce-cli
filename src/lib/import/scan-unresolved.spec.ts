import {describe, expect, it} from 'vitest'

import type {ImporterDefinition} from './importer.js'

import {extractReferences} from '../dependencies/extract-references.js'
import {buildSecretPlaceholder} from '../secret-placeholder.js'
import {createAiModelImporter} from './importers/ai-model.js'
import {createExtensionInstanceImporter, type InstanceImportItem} from './importers/extension-instance.js'
import {createFlowImporter, type FlowImportItem} from './importers/flow.js'
import {noopTransport} from './importers/importer-test-utils.js'
import {createWebhookImporter, type WebhookImportItem} from './importers/webhook.js'
import {Stage} from './orchestrate.js'
import {
  BLOCKED_DEPENDENCY,
  NOT_IN_DEPENDENCY_FILES,
  plannedSkips,
  scanUnresolvedReferences,
} from './scan-unresolved.js'

type Item = {[key: string]: unknown; flowBody?: string; id: string; label: string;}

const toneId = (name: string): string => Buffer.from(`ContentGenerationTone:${name}`).toString('base64')
const brandId = (name: string): string => Buffer.from(`ContentGenerationBrandVoice:${name}`).toString('base64')
const modelId = Buffer.from('ContentGenerationModel:gpt').toString('base64')

function stage(kind: string, items: Item[], overrides: Partial<ImporterDefinition<Item, never>> = {}): Stage {
  const def = {kind, label: (item: Item) => item.label, sourceId: (item: Item) => item.id, ...overrides}
  return {def: def as unknown as Stage['def'], items}
}

const aiModelStage = (...items: Array<{enabled: boolean; id: string; lifecycle?: {stage: string}}>): Stage => ({
  def: createAiModelImporter(noopTransport(), 'hub-1', () => []) as unknown as Stage['def'],
  items,
})

const webhookId = (name: string): string => Buffer.from(`WebhookListener:${name}`).toString('base64')

const webhookStage = (...items: WebhookImportItem[]): Stage => ({
  def: createWebhookImporter(noopTransport(), 'hub-1', () => []) as unknown as Stage['def'],
  items,
})

const hmacWebhook = (id: string, secret: string): WebhookImportItem => ({
  id,
  label: 'Hook',
  schema: 'schema-1',
  security: {algorithm: 'SHA256', encoding: 'HEX', header: 'X-Signature', secret, type: 'hmac'},
})

const flowId = (name: string): string => Buffer.from(`ContentFlow:${name}`).toString('base64')

const instanceId = (name: string): string => Buffer.from(`ExtensionInstance:${name}`).toString('base64')

const instanceStage = (...items: InstanceImportItem[]): Stage => ({
  def: createExtensionInstanceImporter(noopTransport(), 'hub-1', () => []) as unknown as Stage['def'],
  items,
})

const instance = (id: string, env: unknown): InstanceImportItem => ({
  env,
  extension: {id: 'ext-1'},
  extensionRelease: {id: 'rel-1'},
  id,
  label: 'Instance',
})

const flowStage = (...items: FlowImportItem[]): Stage => ({
  def: createFlowImporter(noopTransport(), 'hub-1', () => []) as unknown as Stage['def'],
  items,
})

describe('scanUnresolvedReferences', () => {
  it('flags a reference to an id absent from every stage', () => {
    const brand = {id: brandId('b'), label: 'Brand', tone: {id: toneId('missing')}}

    const scan = scanUnresolvedReferences([stage('brand', [brand])])

    expect(scan.get(brand)).toEqual([
      {id: toneId('missing'), kind: 'tone', reason: NOT_IN_DEPENDENCY_FILES},
    ])
  })

  it('does not flag a reference to an id present in the stages', () => {
    const tone = {id: toneId('t'), label: 'Tone'}
    const brand = {id: brandId('b'), label: 'Brand', tone: {id: toneId('t')}}

    const scan = scanUnresolvedReferences([stage('tone', [tone]), stage('brand', [brand])])

    expect(scan.size).toEqual(0)
  })

  it('ignores an item referencing itself', () => {
    const brand = {id: brandId('b'), label: 'Brand', self: {id: brandId('b')}}

    expect(scanUnresolvedReferences([stage('brand', [brand])]).size).toEqual(0)
  })

  it('flags a reference to an ai-model absent from every stage, like any other id', () => {
    const brand = {id: brandId('b'), label: 'Brand', model: {id: modelId}}

    expect(scanUnresolvedReferences([stage('brand', [brand])]).get(brand)).toEqual([
      {id: modelId, kind: 'ai-model', reason: NOT_IN_DEPENDENCY_FILES},
    ])
  })

  it('blocks dependants of a blocked item, however deep', () => {
    const tone = {brand: {id: brandId('missing')}, id: toneId('t'), label: 'Tone'}
    const brand = {id: brandId('b'), label: 'Brand', tone: {id: toneId('t')}}
    const flow = {brand: {id: brandId('b')}, id: 'flow-1', label: 'Flow'}

    const scan = scanUnresolvedReferences([stage('tone', [tone]), stage('brand', [brand]), stage('flow', [flow])])

    expect(scan.get(tone)?.[0].reason).toEqual(NOT_IN_DEPENDENCY_FILES)
    expect(scan.get(brand)).toEqual([{id: toneId('t'), kind: 'tone', reason: BLOCKED_DEPENDENCY}])
    expect(scan.get(flow)).toEqual([{id: brandId('b'), kind: 'brand', reason: BLOCKED_DEPENDENCY}])
  })

  it('leaves unrelated items alone', () => {
    const blocked = {id: brandId('a'), label: 'A', tone: {id: toneId('missing')}}
    const fine = {id: brandId('b'), label: 'B'}

    const scan = scanUnresolvedReferences([stage('brand', [blocked, fine])])

    expect([...scan.keys()]).toEqual([blocked])
  })

  it('scans main entities against the stage ids, without adding their own', () => {
    const tone = {id: toneId('t'), label: 'Tone'}
    const ok = {label: 'Ok', references: [{id: toneId('t'), kind: 'tone' as const}]}
    const bad = {label: 'Bad', references: [{id: toneId('gone'), kind: 'tone' as const}]}
    const main = [ok, bad].map((entity) => ({item: entity, kind: 'flow', ...entity}))

    const scan = scanUnresolvedReferences([stage('tone', [tone])], main)

    expect([...scan.keys()]).toEqual([bad])
    expect(scan.get(bad)).toEqual([{id: toneId('gone'), kind: 'tone', reason: NOT_IN_DEPENDENCY_FILES}])
  })

  it('uses def.dependencyReferences for references inside a serialised field', () => {
    const flow = {flowBody: JSON.stringify({tone: toneId('gone')}), id: 'flow-1', label: 'Flow'}

    const scan = scanUnresolvedReferences([
      stage('flow', [flow], {dependencyReferences: (item) => extractReferences(item.flowBody as string)}),
    ])

    expect(scan.get(flow)?.[0]).toMatchObject({id: toneId('gone'), kind: 'tone'})
  })

  it('lists each referenced id once per item', () => {
    const brand = {a: toneId('gone'), b: toneId('gone'), id: brandId('b'), label: 'Brand'}

    expect(scanUnresolvedReferences([stage('brand', [brand])]).get(brand)).toHaveLength(1)
  })

  describe('webhooks with a missing secret', () => {
    const placeholder = buildSecretPlaceholder('WEBHOOKS', 'Hook', 'SECRET')

    it('blocks an item referencing a webhook whose secret is still a placeholder, and its dependants', () => {
      const hook = hmacWebhook(webhookId('hook'), placeholder)
      const brand = {hook: {id: webhookId('hook')}, id: brandId('b'), label: 'Brand'}
      const flow = {brand: {id: brandId('b')}, id: 'flow-1', label: 'Flow'}

      const scan = scanUnresolvedReferences([webhookStage(hook), stage('brand', [brand]), stage('flow', [flow])])

      expect(scan.has(hook)).toEqual(false)
      expect(scan.get(brand)).toEqual([
        {
          id: webhookId('hook'),
          kind: 'webhook',
          reason: 'Missing or placeholder HMAC secret in the import data',
        },
      ])
      expect(scan.get(flow)).toEqual([{id: brandId('b'), kind: 'brand', reason: BLOCKED_DEPENDENCY}])
    })

    it('does not block references to a webhook with a real secret or no security', () => {
      const hooks = [
        hmacWebhook(webhookId('real'), 's3cret'),
        {id: webhookId('open'), label: 'Open', schema: 'schema-1', security: {type: 'none' as const}},
      ]
      const brand = {a: {id: webhookId('real')}, b: {id: webhookId('open')}, id: brandId('b'), label: 'Brand'}

      expect(scanUnresolvedReferences([webhookStage(...hooks), stage('brand', [brand])]).size).toEqual(0)
    })
  })

  describe('extension instances with a placeholder secret in env', () => {
    const placeholder = buildSecretPlaceholder('EXTENSIONS', 'Ext', 'v1', 'Instance', 'API_KEY')

    it('blocks an item referencing the instance, and its dependants', () => {
      const inst = instance(instanceId('inst'), {API_KEY: placeholder})
      const brand = {id: brandId('b'), inst: {id: instanceId('inst')}, label: 'Brand'}
      const flow = {brand: {id: brandId('b')}, id: 'flow-1', label: 'Flow'}

      const scan = scanUnresolvedReferences([instanceStage(inst), stage('brand', [brand]), stage('flow', [flow])])

      expect(scan.has(inst)).toEqual(false)
      expect(scan.get(brand)).toEqual([
        {id: instanceId('inst'), kind: 'extension-instance', reason: 'Placeholder secret in env in the import data'},
      ])
      expect(scan.get(flow)).toEqual([{id: brandId('b'), kind: 'brand', reason: BLOCKED_DEPENDENCY}])
    })

    it('does not block references to an instance with real env values', () => {
      const inst = instance(instanceId('inst'), {API_KEY: 'real'})
      const brand = {id: brandId('b'), inst: {id: instanceId('inst')}, label: 'Brand'}

      expect(scanUnresolvedReferences([instanceStage(inst), stage('brand', [brand])]).size).toEqual(0)
    })
  })

  describe('flows with invalid JSON', () => {
    it('blocks an item referencing a flow whose definition is not valid JSON', () => {
      const broken = {description: 'd', flow: '{not json', id: flowId('broken'), label: 'Broken'}
      const brand = {flow: {id: flowId('broken')}, id: brandId('b'), label: 'Brand'}

      const scan = scanUnresolvedReferences([flowStage(broken), stage('brand', [brand])])

      expect(scan.has(broken)).toEqual(false)
      expect(scan.get(brand)).toEqual([
        {id: flowId('broken'), kind: 'flow', reason: 'The flow definition is not valid JSON'},
      ])
    })

    it('does not block references to a flow with valid JSON', () => {
      const flow = {description: 'd', flow: '{}', id: flowId('ok'), label: 'Ok'}
      const brand = {flow: {id: flowId('ok')}, id: brandId('b'), label: 'Brand'}

      expect(scanUnresolvedReferences([flowStage(flow), stage('brand', [brand])]).size).toEqual(0)
    })
  })

  describe('deprecated AI models', () => {
    it('blocks an item referencing a RETIRED model, and its dependants', () => {
      const model = {enabled: true, id: modelId, lifecycle: {stage: 'RETIRED'}}
      const template = {id: brandId('t'), label: 'Template', model: {id: modelId}}
      const flow = {brand: {id: brandId('t')}, id: 'flow-1', label: 'Flow'}

      const scan = scanUnresolvedReferences([aiModelStage(model), stage('brand', [template]), stage('flow', [flow])])

      expect(scan.has(model)).toEqual(false)
      expect(scan.get(template)).toEqual([
        {id: modelId, kind: 'ai-model', reason: 'model has been deprecated'},
      ])
      expect(scan.get(flow)).toEqual([{id: brandId('t'), kind: 'brand', reason: BLOCKED_DEPENDENCY}])
    })

    it('does not block references to models that are not RETIRED', () => {
      const template = {id: brandId('t'), label: 'Template', model: {id: modelId}}

      const scan = scanUnresolvedReferences([
        aiModelStage({enabled: false, id: modelId, lifecycle: {stage: 'GA'}}),
        stage('brand', [template]),
      ])

      expect(scan.size).toEqual(0)
    })
  })

  describe('plannedSkips', () => {
    it('lists items blocked by a dependency, and items their importer will skip, with a reason for each', () => {
      const placeholder = buildSecretPlaceholder('WEBHOOKS', 'Hook', 'SECRET')
      const hook = hmacWebhook(webhookId('hook'), placeholder)
      const broken = {description: 'd', flow: '{not json', id: flowId('broken'), label: 'Broken'}
      const fine = {description: 'd', flow: '{}', id: flowId('fine'), label: 'Fine'}
      const brand = {gone: {id: toneId('gone')}, id: brandId('b'), label: 'Brand'}
      const main = {item: {label: 'Main'}, kind: 'flow', label: 'Main', references: [{id: brandId('b'), kind: 'brand' as const}]}
      const stages = [webhookStage(hook), flowStage(broken, fine), stage('brand', [brand])]

      const skips = plannedSkips(stages, [main], scanUnresolvedReferences(stages, [main]))

      expect(skips).toEqual([
        {kind: 'webhook', label: 'Hook', reason: 'Missing or placeholder HMAC secret in the import data'},
        {kind: 'flow', label: 'Broken', reason: 'The flow definition is not valid JSON'},
        {
          kind: 'brand',
          label: 'Brand',
          reason: `has unresolved dependencies - tone "${toneId('gone')}" (${NOT_IN_DEPENDENCY_FILES})`,
        },
        {
          kind: 'flow',
          label: 'Main',
          reason: `has unresolved dependencies - brand "${brandId('b')}" (${BLOCKED_DEPENDENCY})`,
        },
      ])
    })

    it('lists a main entity its importer will skip, keyed by its display noun', () => {
      const placeholder = buildSecretPlaceholder('EXTENSIONS', 'Ext', 'v1', 'Instance', 'API_KEY')
      const main = {
        item: instance(instanceId('inst'), {API_KEY: placeholder}),
        kind: 'extension instance',
        label: 'Instance',
        references: [],
      }

      expect(plannedSkips([], [main], new Map())).toEqual([
        {kind: 'extension instance', label: 'Instance', reason: 'Placeholder secret in env in the import data'},
      ])
    })

    it('is empty when nothing will be skipped', () => {
      const tone = {id: toneId('t'), label: 'Tone'}
      const stages = [stage('tone', [tone])]

      expect(plannedSkips(stages, [], scanUnresolvedReferences(stages))).toEqual([])
    })
  })
})
