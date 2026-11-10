import {mkdir, readdir, writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {DependencyCollection} from './resolve-dependencies.js'

import {prepareOutputDir, writeDependencies} from './dependency-writer.js'

vi.mock('node:fs/promises', () => ({
  mkdir: vi.fn(),
  readdir: vi.fn(),
  writeFile: vi.fn(),
}))

const mkdirMock = vi.mocked(mkdir)
const readdirMock = vi.mocked(readdir)
const writeFileMock = vi.mocked(writeFile)

function enoent(): NodeJS.ErrnoException {
  const error = new Error('ENOENT') as NodeJS.ErrnoException
  error.code = 'ENOENT'
  return error
}

describe('dependency-writer', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    vi.clearAllMocks()
  })

  describe('prepareOutputDir', () => {
    it('creates the directory when it does not exist', async () => {
      readdirMock.mockRejectedValueOnce(enoent())

      await prepareOutputDir('./deps')

      expect(mkdirMock).toHaveBeenCalledWith('./deps', {recursive: true})
    })

    it('accepts an existing empty directory', async () => {
      readdirMock.mockResolvedValueOnce([])

      await expect(prepareOutputDir('./deps')).resolves.toBeUndefined()
      expect(mkdirMock).not.toHaveBeenCalled()
    })

    it('throws when the directory already contains files', async () => {
      readdirMock.mockResolvedValueOnce(['existing.json'] as unknown as Awaited<ReturnType<typeof readdir>>)

      await expect(prepareOutputDir('./deps')).rejects.toThrow('is not empty')
    })

    it.each(['.DS_Store', 'desktop.ini', 'Thumbs.db'])('accepts a directory containing only %s', async (entry) => {
      readdirMock.mockResolvedValueOnce([entry] as unknown as Awaited<ReturnType<typeof readdir>>)

      await expect(prepareOutputDir('./deps')).resolves.toBeUndefined()
    })

    it('lists conflicting entries and ignores OS metadata files in the error', async () => {
      readdirMock.mockResolvedValueOnce(['.DS_Store', 'existing.json'] as unknown as Awaited<
        ReturnType<typeof readdir>
      >)

      await expect(prepareOutputDir('./deps')).rejects.toThrow('is not empty (contains: existing.json)')
    })
  })

  describe('writeDependencies', () => {
    const collection: DependencyCollection = new Map([
      [
        'ai-model',
        new Map([
          ['m1', {enabled: true, id: 'm1'}],
          ['m2', {enabled: false, id: 'm2'}],
        ]),
      ],
      ['brand', new Map([['b1', {id: 'b1', label: 'Brand 1'}]])],
      ['tone', new Map()],
    ])

    it('writes one ndjson file per non-empty kind and skips empty kinds', async () => {
      const written = await writeDependencies('./deps', collection, 'ndjson')

      const files = writeFileMock.mock.calls.map(([path]) => String(path))
      expect(files).toContain(join('./deps', 'brands.jsonl'))
      expect(files).toContain(join('./deps', 'ai-models.jsonl'))
      expect(files.some((file) => file.includes('tones'))).toBe(false)

      const aiModels = writeFileMock.mock.calls.find(([path]) => String(path).endsWith('ai-models.jsonl'))
      expect(aiModels?.[1]).toBe('{"enabled":true,"id":"m1"}\n{"enabled":false,"id":"m2"}')

      expect(written).toEqual([
        {count: 2, file: join('./deps', 'ai-models.jsonl'), kind: 'ai-model'},
        {count: 1, file: join('./deps', 'brands.jsonl'), kind: 'brand'},
      ])
    })

    it('writes JSON array files with --format json', async () => {
      await writeDependencies('./deps', collection, 'json')

      const brands = writeFileMock.mock.calls.find(([path]) => String(path).endsWith('brands.json'))
      expect(brands?.[1]).toBe(JSON.stringify([{id: 'b1', label: 'Brand 1'}], null, 2))
    })
  })
})
