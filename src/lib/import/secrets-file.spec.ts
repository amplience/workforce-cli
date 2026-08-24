import {describe, expect, it} from 'vitest'

import {applySecrets, parseSecretsFile} from './secrets-file.js'

describe('secrets-file', () => {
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
  })

  describe('applySecrets', () => {
    it('replaces every occurrence of a placeholder', () => {
      const contents = '{"a":"{{SECRET}}","b":"{{SECRET}}"}'
      expect(applySecrets(contents, [{from: '{{SECRET}}', to: 'real-value'}])).toEqual({
        replaced: ['{{SECRET}}'],
        result: '{"a":"real-value","b":"real-value"}',
      })
    })

    it('applies every mapping in order', () => {
      const contents = '{{A}} {{B}}'
      expect(
        applySecrets(contents, [
          {from: '{{A}}', to: '1'},
          {from: '{{B}}', to: '2'},
        ]),
      ).toEqual({replaced: ['{{A}}', '{{B}}'], result: '1 2'})
    })

    it('returns the contents unchanged when there are no mappings', () => {
      expect(applySecrets('{{A}}', [])).toEqual({replaced: [], result: '{{A}}'})
    })

    it('leaves unmatched placeholders untouched', () => {
      expect(applySecrets('{{A}} {{B}}', [{from: '{{A}}', to: '1'}])).toEqual({
        replaced: ['{{A}}'],
        result: '1 {{B}}',
      })
    })
  })
})
