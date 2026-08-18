import {describe, expect, it} from 'vitest'

import {decodeKind, ENTITY_FILE_BASENAME, mapKind, resolveEntityKind} from './entity-kinds.js'

const encode = (value: string): string => Buffer.from(value).toString('base64')

describe('entity-kinds', () => {
  describe('decodeKind', () => {
    it('returns the Kind prefix of a base64 global id', () => {
      expect(decodeKind(encode('Extension:17638d53-5643-4cd4-b7d2-3aa5fd06e94e'))).toBe('Extension')
      expect(decodeKind(encode('WebhookListener:c3f3c093'))).toBe('WebhookListener')
    })

    it('returns undefined for values that are not standard base64', () => {
      expect(decodeKind('output-chat-message')).toBeUndefined()
      expect(decodeKind('template-abc')).toBeUndefined()
      expect(decodeKind('webhook-trigger')).toBeUndefined()
    })

    it('returns undefined when the decoded value has no Kind prefix', () => {
      expect(decodeKind(encode('nokindhere'))).toBeUndefined()
    })
  })

  describe('mapKind', () => {
    it('returns undefined for an undefined or unknown kind', () => {
      const noKind: string | undefined = undefined
      expect(mapKind(noKind)).toBeUndefined()
      expect(mapKind('Something')).toBeUndefined()
      expect(mapKind('User')).toBeUndefined()
    })
  })

  describe('resolveEntityKind', () => {
    it.each([
      ['Extension', 'extension'],
      ['ExtensionInstance', 'extension-instance'],
      ['ExtensionRelease', 'extension-release'],
      ['ContentFlow', 'flow'],
      ['ContentGenerationBriefTemplate', 'custom-template'],
      ['ContentGenerationBrandVoice', 'brand'],
      ['ContentGenerationTone', 'tone'],
      ['ContentGenerationAudience', 'audience'],
      ['ContentGenerationModel', 'ai-model'],
      ['WebhookListener', 'webhook'],
    ])('maps %s ids to %s', (graphqlKind, entityKind) => {
      expect(resolveEntityKind(encode(`${graphqlKind}:some-uuid`))).toBe(entityKind)
    })

    it('ignores User and unknown kinds', () => {
      expect(resolveEntityKind(encode('User:07d3a130'))).toBeUndefined()
      expect(resolveEntityKind(encode('Agent:abc'))).toBeUndefined()
      expect(resolveEntityKind('not-an-id')).toBeUndefined()
    })
  })

  describe('ENTITY_FILE_BASENAME', () => {
    it('uses the pluralised type name for every kind', () => {
      expect(ENTITY_FILE_BASENAME).toEqual({
        'ai-model': 'ai-models',
        audience: 'audiences',
        brand: 'brands',
        'custom-template': 'custom-templates',
        extension: 'extensions',
        'extension-instance': 'extension-instances',
        'extension-release': 'extension-releases',
        flow: 'flows',
        tone: 'tones',
        webhook: 'webhooks',
      })
    })
  })
})
