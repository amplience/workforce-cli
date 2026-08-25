import {mkdir, mkdtemp, readFile, rm, stat, writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {afterEach, beforeEach, describe, expect, it} from 'vitest'

import type {Resolvers} from '../dependencies/resolve-dependencies.js'

import {assertBackupDirUsable, createBackupDir, MANIFEST_FILE, writeBackup} from './backup.js'

const context = {
  argv: ['--file', 'tones.jsonl'],
  cliVersion: '1.2.3',
  command: 'tones import',
  hubId: 'hub-123',
  profile: 'dev',
  source: 'tones.jsonl',
}

const entities: Record<string, unknown> = {
  'brand-1': {id: 'brand-1', label: 'Acme'},
  'tone-1': {id: 'tone-1', label: 'Friendly'},
}

const resolveEntity = async (id: string) => entities[id]

function resolvers(): Resolvers {
  return {
    'ai-model': resolveEntity,
    audience: resolveEntity,
    brand: resolveEntity,
    'custom-template': resolveEntity,
    extension: resolveEntity,
    'extension-instance': resolveEntity,
    'extension-release': resolveEntity,
    flow: resolveEntity,
    tone: resolveEntity,
    webhook: resolveEntity,
  }
}

/** Permission bits as an octal string, e.g. "600". */
async function permissions(target: string): Promise<string> {
  return (await stat(target)).mode.toString(8).slice(-3)
}

describe('backup', () => {
  let dir: string

  beforeEach(async () => {
    dir = path.join(await mkdtemp(path.join(tmpdir(), 'workforce-cli-backup-')), 'run')
  })

  afterEach(async () => {
    await rm(path.dirname(dir), {force: true, recursive: true})
  })

  describe('assertBackupDirUsable', () => {
    it('accepts a directory that does not exist yet', async () => {
      await expect(assertBackupDirUsable(dir)).resolves.toBeUndefined()
    })

    it('accepts an empty directory', async () => {
      await mkdir(dir, {recursive: true})
      await expect(assertBackupDirUsable(dir)).resolves.toBeUndefined()
    })

    it('refuses to write into a directory that already holds something', async () => {
      await mkdir(dir, {recursive: true})
      await writeFile(path.join(dir, 'existing.jsonl'), '{}')

      await expect(assertBackupDirUsable(dir)).rejects.toThrow('is not empty')
    })
  })

  describe('writeBackup', () => {
    beforeEach(async () => {
      await createBackupDir(dir)
    })

    it('writes one re-importable NDJSON file per entity kind', async () => {
      const result = await writeBackup({
        context,
        dir,
        resolvers: resolvers(),
        seeds: [
          {id: 'tone-1', kind: 'tone'},
          {id: 'brand-1', kind: 'brand'},
        ],
      })

      expect(result.total).toEqual(2)
      expect(JSON.parse(await readFile(path.join(dir, 'tones.jsonl'), 'utf8'))).toEqual(entities['tone-1'])
      expect(JSON.parse(await readFile(path.join(dir, 'brands.jsonl'), 'utf8'))).toEqual(entities['brand-1'])
    })

    it('describes the run in a manifest', async () => {
      await writeBackup({context, dir, resolvers: resolvers(), seeds: [{id: 'tone-1', kind: 'tone'}]})

      expect(JSON.parse(await readFile(path.join(dir, MANIFEST_FILE), 'utf8'))).toMatchObject({
        ...context,
        counts: {tone: 1},
        version: 1,
      })
    })

    it('reports entities it could not read back instead of aborting', async () => {
      const result = await writeBackup({
        context,
        dir,
        resolvers: resolvers(),
        seeds: [
          {id: 'tone-1', kind: 'tone'},
          {id: 'gone', kind: 'tone'},
        ],
      })

      expect(result.missing).toEqual([{id: 'gone', kind: 'tone'}])
      expect(result.total).toEqual(1)
    })

    it('keeps the backup readable only by its owner where supported', async () => {
      await writeBackup({context, dir, resolvers: resolvers(), seeds: [{id: 'tone-1', kind: 'tone'}]})

      const directoryMode = process.platform === 'win32' ? '666' : '700'
      const fileMode = process.platform === 'win32' ? '666' : '600'
      expect(await permissions(dir)).toEqual(directoryMode)
      expect(await permissions(path.join(dir, 'tones.jsonl'))).toEqual(fileMode)
      expect(await permissions(path.join(dir, MANIFEST_FILE))).toEqual(fileMode)
    })
  })
})
