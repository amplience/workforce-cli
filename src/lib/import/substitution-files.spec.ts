import {describe, expect, it} from 'vitest'

import {
  applyAndReport,
  applyMappings,
  findRemainingMappings,
  findUnusedMappings,
  parseSecretsFile,
  parseSubstitutionsFile,
} from './substitution-files.js'

describe('substitution-files', () => {
  describe('parseSecretsFile', () => {
    it('parses a secrets file into mappings', () => {
      const contents = JSON.stringify({secrets: [{from: '{{PLACEHOLDER}}', to: 'real-value'}]})
      expect(parseSecretsFile(contents)).toEqual([{from: '{{PLACEHOLDER}}', to: 'real-value'}])
    })

    it('parses multiple mappings', () => {
      const contents = JSON.stringify({
        secrets: [
          {from: '{{A}}', to: '1'},
          {from: '{{B}}', to: '2'},
        ],
      })
      expect(parseSecretsFile(contents)).toEqual([
        {from: '{{A}}', to: '1'},
        {from: '{{B}}', to: '2'},
      ])
    })

    it('throws when the contents are not valid JSON', () => {
      expect(() => parseSecretsFile('not json')).toThrow('Secrets file is not valid JSON')
    })

    it('throws when "secrets" is missing', () => {
      expect(() => parseSecretsFile(JSON.stringify({}))).toThrow('Secrets file must contain a "secrets" array')
    })

    it('throws when "secrets" is not an array', () => {
      expect(() => parseSecretsFile(JSON.stringify({secrets: 'nope'}))).toThrow(
        'Secrets file must contain a "secrets" array',
      )
    })

    it('throws when an entry is missing "from" or "to"', () => {
      expect(() => parseSecretsFile(JSON.stringify({secrets: [{from: '{{A}}'}]}))).toThrow(
        'Secrets file entry 1 must have "from" and "to" string properties',
      )
    })

    it('throws when "from" is empty', () => {
      expect(() => parseSecretsFile(JSON.stringify({secrets: [{from: '', to: 'real-value'}]}))).toThrow(
        'Secrets file entry 1 must have a non-empty "from" property',
      )
    })
  })

  describe('applyMappings', () => {
    it('replaces every occurrence of a placeholder', () => {
      const contents = '{"a":"{{SECRET}}","b":"{{SECRET}}"}'
      expect(applyMappings(contents, [{from: '{{SECRET}}', to: 'real-value'}])).toEqual({
        multiple: new Set(['{{SECRET}}']),
        replaced: new Set(['{{SECRET}}']),
        result: '{"a":"real-value","b":"real-value"}',
      })
    })

    it('applies every mapping in order', () => {
      const contents = '{{A}} {{B}}'
      expect(
        applyMappings(contents, [
          {from: '{{A}}', to: '1'},
          {from: '{{B}}', to: '2'},
        ]),
      ).toEqual({multiple: new Set(), replaced: new Set(['{{A}}', '{{B}}']), result: '1 2'})
    })

    it('returns the contents unchanged when there are no mappings', () => {
      expect(applyMappings('{{A}}', [])).toEqual({multiple: new Set(), replaced: new Set(), result: '{{A}}'})
    })

    it('leaves unmatched placeholders untouched', () => {
      expect(applyMappings('{{A}} {{B}}', [{from: '{{A}}', to: '1'}])).toEqual({
        multiple: new Set(),
        replaced: new Set(['{{A}}']),
        result: '1 {{B}}',
      })
    })

    it('reports a "from" matched more than once', () => {
      expect(applyMappings('a a a', [{from: 'a', to: 'b'}])).toEqual({
        multiple: new Set(['a']),
        replaced: new Set(['a']),
        result: 'b b b',
      })
    })

    it('does not report a "from" matched exactly once', () => {
      expect(applyMappings('a', [{from: 'a', to: 'b'}])).toEqual({
        multiple: new Set(),
        replaced: new Set(['a']),
        result: 'b',
      })
    })
  })

  describe('parseSubstitutionsFile', () => {
    it('parses a substitutions file into mappings', () => {
      const contents = JSON.stringify({substitutions: [{from: 'old-hub', to: 'new-hub'}]})
      expect(parseSubstitutionsFile(contents)).toEqual([{from: 'old-hub', to: 'new-hub'}])
    })

    it('parses multiple mappings', () => {
      const contents = JSON.stringify({
        substitutions: [
          {from: 'a', to: '1'},
          {from: 'b', to: '2'},
        ],
      })
      expect(parseSubstitutionsFile(contents)).toEqual([
        {from: 'a', to: '1'},
        {from: 'b', to: '2'},
      ])
    })

    it('throws when the contents are not valid JSON', () => {
      expect(() => parseSubstitutionsFile('not json')).toThrow('Substitutions file is not valid JSON')
    })

    it('throws when "substitutions" is missing', () => {
      expect(() => parseSubstitutionsFile(JSON.stringify({}))).toThrow(
        'Substitutions file must contain a "substitutions" array',
      )
    })

    it('throws when "substitutions" is not an array', () => {
      expect(() => parseSubstitutionsFile(JSON.stringify({substitutions: 'nope'}))).toThrow(
        'Substitutions file must contain a "substitutions" array',
      )
    })

    it('throws when an entry is missing "from" or "to"', () => {
      expect(() => parseSubstitutionsFile(JSON.stringify({substitutions: [{from: 'a'}]}))).toThrow(
        'Substitutions file entry 1 must have "from" and "to" string properties',
      )
    })

    it('throws when "from" is empty', () => {
      expect(() => parseSubstitutionsFile(JSON.stringify({substitutions: [{from: '', to: 'b'}]}))).toThrow(
        'Substitutions file entry 1 must have a non-empty "from" property',
      )
    })
  })

  describe('findRemainingMappings', () => {
    it('reports a "from" whose "to" reintroduces it', () => {
      const {result} = applyMappings('a', [{from: 'a', to: 'ab'}])
      expect(findRemainingMappings(result, [{from: 'a', to: 'ab'}])).toEqual(new Set(['a']))
    })

    it('returns nothing when every "from" was fully replaced', () => {
      const {result} = applyMappings('a b', [
        {from: 'a', to: '1'},
        {from: 'b', to: '2'},
      ])
      expect(
        findRemainingMappings(result, [
          {from: 'a', to: '1'},
          {from: 'b', to: '2'},
        ]),
      ).toEqual(new Set())
    })

    it('de-duplicates repeated "from" values', () => {
      expect(findRemainingMappings('aa', [{from: 'a', to: 'a'}])).toEqual(new Set(['a']))
    })
  })

  describe('findUnusedMappings', () => {
    it('reports a "from" that never matched', () => {
      expect(findUnusedMappings(new Set(), [{from: 'a', to: '1'}])).toEqual(new Set(['a']))
    })

    it('excludes a "from" that was applied', () => {
      expect(
        findUnusedMappings(new Set(['a']), [
          {from: 'a', to: '1'},
          {from: 'b', to: '2'},
        ]),
      ).toEqual(new Set(['b']))
    })

    it('de-duplicates repeated "from" values', () => {
      expect(
        findUnusedMappings(new Set(), [
          {from: 'a', to: '1'},
          {from: 'a', to: '2'},
        ]),
      ).toEqual(new Set(['a']))
    })
  })

  describe('applyAndReport', () => {
    it('returns replaced, result, unresolved and unused in one call', () => {
      const result = applyAndReport('{{A}} {{B}}', [{from: '{{A}}', to: '1'}], (r) =>
        r.includes('{{B}}') ? new Set(['{{B}}']) : new Set(),
      )
      expect(result).toEqual({
        multiple: new Set(),
        replaced: new Set(['{{A}}']),
        result: '1 {{B}}',
        unresolved: new Set(['{{B}}']),
        unused: new Set(),
      })
    })

    it('reports unused when a mapping never matched', () => {
      const result = applyAndReport('hello', [{from: 'absent', to: 'x'}], () => new Set())
      expect(result.replaced).toEqual(new Set())
      expect(result.unused).toEqual(new Set(['absent']))
    })

    it('returns empty unresolved and unused when every mapping matched and nothing remains', () => {
      const result = applyAndReport('{{A}}', [{from: '{{A}}', to: '1'}], () => new Set())
      expect(result).toEqual({
        multiple: new Set(),
        replaced: new Set(['{{A}}']),
        result: '1',
        unresolved: new Set(),
        unused: new Set(),
      })
    })

    it('reports a "from" matched more than once', () => {
      const result = applyAndReport('{{A}} {{A}}', [{from: '{{A}}', to: '1'}], () => new Set())
      expect(result.multiple).toEqual(new Set(['{{A}}']))
    })
  })
})
