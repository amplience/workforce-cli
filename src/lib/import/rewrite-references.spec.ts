import {describe, expect, it} from 'vitest'

import {rewriteFlowDefinition, rewriteReferences} from './rewrite-references.js'

describe('rewrite-references', () => {
  describe('rewriteReferences', () => {
    it('replaces a whole-string id anywhere in a nested structure', () => {
      const idMap = new Map([['src-id', 'tgt-id']])
      const value = {a: {b: ['src-id', 'other']}, c: 'src-id'}

      expect(rewriteReferences(value, idMap)).toEqual({a: {b: ['tgt-id', 'other']}, c: 'tgt-id'})
    })

    it('replaces an id embedded in a composite string', () => {
      const idMap = new Map([['ext123', 'EXT999']])
      const value = {actions: ['template-ext123', 'ext123-hello']}

      expect(rewriteReferences(value, idMap)).toEqual({actions: ['template-EXT999', 'EXT999-hello']})
    })

    it('leaves unmapped ids untouched and does not mutate the input', () => {
      const idMap = new Map([['a', 'b']])
      const value = {keep: 'zzz'}

      const result = rewriteReferences(value, idMap)

      expect(result).toEqual({keep: 'zzz'})
      expect(value).toEqual({keep: 'zzz'})
    })
  })

  describe('rewriteFlowDefinition', () => {
    // A ContentGenerationTone global id: base64("ContentGenerationTone:key").
    const toneSource = Buffer.from('ContentGenerationTone:src').toString('base64')

    it('rewrites mapped dependency ids inside the flow definition', () => {
      const idMap = new Map([[toneSource, 'tone-target']])
      const flowJson = JSON.stringify({steps: [{tone: toneSource}]})

      const {json, unmapped} = rewriteFlowDefinition(flowJson, idMap)

      expect(JSON.parse(json)).toEqual({steps: [{tone: 'tone-target'}]})
      expect(unmapped).toEqual([])
    })

    it('reports dependency references that are not in the id-map', () => {
      const flowJson = JSON.stringify({steps: [{tone: toneSource}]})

      const {json, unmapped} = rewriteFlowDefinition(flowJson, new Map())

      expect(JSON.parse(json)).toEqual({steps: [{tone: toneSource}]})
      expect(unmapped).toHaveLength(1)
      expect(unmapped[0]).toMatchObject({id: toneSource, kind: 'tone'})
    })

    it('reports references mapped to an unresolved placeholder and substitutes it', () => {
      const idMap = new Map([[toneSource, `__workforce-unresolved__:${toneSource}`]])
      const flowJson = JSON.stringify({steps: [{tone: toneSource}]})

      const {json, unmapped} = rewriteFlowDefinition(flowJson, idMap)

      expect(JSON.parse(json)).toEqual({steps: [{tone: `__workforce-unresolved__:${toneSource}`}]})
      expect(unmapped).toHaveLength(1)
      expect(unmapped[0]).toMatchObject({id: toneSource, kind: 'tone'})
    })

    it('throws on malformed flow JSON', () => {
      expect(() => rewriteFlowDefinition('not json', new Map())).toThrow('not valid JSON')
    })

    it('does not report global ai-model ids as unresolved', () => {
      // A ContentGenerationModel global id: base64("ContentGenerationModel:key").
      const modelId = Buffer.from('ContentGenerationModel:abc').toString('base64')
      const flowJson = JSON.stringify({steps: [{model: modelId}]})

      const {json, unmapped} = rewriteFlowDefinition(flowJson, new Map())

      expect(JSON.parse(json)).toEqual({steps: [{model: modelId}]})
      expect(unmapped).toEqual([])
    })
  })
})
