import {mkdtemp, readFile, rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {describe, expect, it} from 'vitest'

import {createSubstitutionsOutputWriter, deriveMainFilename} from './substitutions-output.js'

describe('substitutions-output', () => {
  describe('deriveMainFilename', () => {
    it('keeps the basename of a quoted file path', () => {
      expect(deriveMainFilename('"/a/b/flows.json"', 'flow')).toBe('flows.json')
    })

    it('falls back to the entity noun when the contents were provided inline', () => {
      expect(deriveMainFilename('the provided contents', 'flow')).toBe('flow.json')
    })
  })

  describe('createSubstitutionsOutputWriter', () => {
    it('writes the main file and reports it on stderr', async () => {
      const outdir = await mkdtemp(join(tmpdir(), 'subs-out-'))
      const messages: string[] = []

      try {
        const write = createSubstitutionsOutputWriter({
          entityNoun: 'flow',
          logToStderr: (message) => messages.push(message),
          outdir,
        })
        await write('{"a":1}', {path: 'inline'})

        expect(await readFile(join(outdir, 'flow.json'), 'utf8')).toBe('{"a":1}')
        expect(messages).toEqual([`[dry-run] Wrote substituted contents to ${join(outdir, 'flow.json')}`])
      } finally {
        await rm(outdir, {force: true, recursive: true})
      }
    })
  })
})
