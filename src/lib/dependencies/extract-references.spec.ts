import {describe, expect, it} from 'vitest'

import type {EntityRef} from './entity-kinds.js'

import {collectReferences, extractReferences} from './extract-references.js'

const encode = (value: string): string => Buffer.from(value).toString('base64')

const ids = {
  audience: encode('ContentGenerationAudience:a1'),
  brand: encode('ContentGenerationBrandVoice:b1'),
  instance: encode('ExtensionInstance:i1'),
  model1: encode('ContentGenerationModel:m1'),
  model2: encode('ContentGenerationModel:m2'),
  template: encode('ContentGenerationBriefTemplate:t1'),
  tone: encode('ContentGenerationTone:to1'),
  user: encode('User:u1'),
  virtualOnly: encode('ContentGenerationModel:virtual-only'),
  webhook: encode('WebhookListener:w1'),
  webhookUnused: encode('WebhookListener:w2'),
}

const sampleFlow = {
  actions: [
    {action: 'extension-action', config: {instanceId: ids.instance}},
    {action: `template-${ids.template}`, config: {model: ids.model1}},
    {action: 'translation-agent', config: {model: ids.model2}},
    {action: 'human-review', config: {reviewers: [ids.user]}},
    {action: 'webhook-trigger', config: {'amp:webhookId': ids.webhook}},
  ],
  edges: [{inputs: {'amp:audience': ids.audience, 'amp:brandVoice': ids.brand, 'amp:tone': ids.tone}}],
  virtualActions: [
    {
      data: {
        instances: [{id: ids.instance}],
        templateId: ids.template,
        // virtualActions is derived, not an actual dependency, so nothing in
        // here should be extracted — including this virtual-only model.
        virtualOnlyRef: ids.virtualOnly,
        webhookListeners: [{webhookId: ids.webhook}, {webhookId: ids.webhookUnused}],
      },
    },
  ],
}

const sortRefs = (refs: EntityRef[]): EntityRef[] =>
  [...refs].sort((a, b) => (a.kind + a.id).localeCompare(b.kind + b.id))

describe('extract-references', () => {
  describe('extractReferences', () => {
    it('extracts and de-duplicates references from anywhere in the flow', () => {
      const refs = sortRefs(extractReferences(JSON.stringify(sampleFlow)))

      expect(refs).toEqual(
        sortRefs([
          {id: ids.instance, kind: 'extension-instance'},
          {id: ids.model1, kind: 'ai-model'},
          {id: ids.model2, kind: 'ai-model'},
          {id: ids.webhook, kind: 'webhook'},
          {id: ids.brand, kind: 'brand'},
          {id: ids.tone, kind: 'tone'},
          {id: ids.audience, kind: 'audience'},
        ]),
      )
    })

    it('finds ids in arbitrary nested locations, not just known keys', () => {
      const nestedId = encode('ContentGenerationModel:deep')
      const flow = {
        actions: [{config: {schema: {oneOf: [{const: nestedId}]}}}],
        somethingUnexpected: {list: [{whatever: nestedId}]},
      }

      const refs = extractReferences(JSON.stringify(flow))
      expect(refs).toEqual([{id: nestedId, kind: 'ai-model'}])
    })

    it('ignores User ids', () => {
      const refs = extractReferences(JSON.stringify(sampleFlow))
      expect(refs.some((ref) => ref.id === ids.user)).toBe(false)
    })

    it('skips the entire virtualActions subtree', () => {
      const refs = extractReferences(JSON.stringify(sampleFlow))
      // References that appear only inside virtualActions are not extracted:
      // the virtual-only model, the unused webhook, and the standalone
      // templateId (in `actions` the template id is only embedded in a string).
      expect(refs.some((ref) => ref.id === ids.virtualOnly)).toBe(false)
      expect(refs.some((ref) => ref.id === ids.webhookUnused)).toBe(false)
      expect(refs.some((ref) => ref.id === ids.template)).toBe(false)
      // References that also appear outside virtualActions are still extracted.
      expect(refs.some((ref) => ref.id === ids.webhook)).toBe(true)
      expect(refs.some((ref) => ref.id === ids.instance)).toBe(true)
    })

    it('returns an empty array for a flow with no references', () => {
      expect(extractReferences(JSON.stringify({actions: [], edges: [], virtualActions: []}))).toEqual([])
    })

    it('throws when the flow definition is not valid JSON', () => {
      expect(() => extractReferences('not json')).toThrow('not valid JSON')
    })
  })

  describe('collectReferences', () => {
    it('excludes the entity own id passed as selfId', () => {
      const brand = {id: ids.brand, label: 'Anya Finn', tone: {id: ids.tone}}

      const refs = collectReferences(brand, ids.brand)

      expect(refs).toEqual([{id: ids.tone, kind: 'tone'}])
    })

    it('includes the entity own id when no selfId is given', () => {
      const brand = {id: ids.brand, label: 'Anya Finn', tone: {id: ids.tone}}

      const refs = sortRefs(collectReferences(brand))

      expect(refs).toEqual(
        sortRefs([
          {id: ids.brand, kind: 'brand'},
          {id: ids.tone, kind: 'tone'},
        ]),
      )
    })
  })
})
