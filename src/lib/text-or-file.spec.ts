import {readFile, stat} from 'node:fs/promises'
import {afterEach, describe, expect, it, vi} from 'vitest'

import {looksLikeFilePath, resolveTextOrFile} from './text-or-file.js'

vi.mock('node:fs/promises', () => ({
  readFile: vi.fn(),
  stat: vi.fn(),
}))

const readFileMock = vi.mocked(readFile)
const statMock = vi.mocked(stat)

describe('text-or-file', () => {
  describe('looksLikeFilePath', () => {
    it('is false for values starting with JSON delimiters', () => {
      expect(looksLikeFilePath('{"a":1}')).toBe(false)
      expect(looksLikeFilePath('["a"]')).toBe(false)
      expect(looksLikeFilePath('"a string"')).toBe(false)
    })

    it('is true for values with a path separator or file extension', () => {
      expect(looksLikeFilePath('./file.json')).toBe(true)
      expect(looksLikeFilePath('/absolute/path.txt')).toBe(true)
      expect(looksLikeFilePath('~/file.json')).toBe(true)
      expect(looksLikeFilePath('file.json')).toBe(true)
    })

    it('is false for values containing whitespace', () => {
      expect(looksLikeFilePath('not a path.json')).toBe(false)
    })

    it('is false for plain literal text with no extension or separator', () => {
      expect(looksLikeFilePath('plaintext')).toBe(false)
    })
  })

  describe('resolveTextOrFile', () => {
    afterEach(() => {
      vi.clearAllMocks()
    })

    it('reads the file contents when the value resolves to a file', async () => {
      statMock.mockResolvedValue({isFile: () => true} as Awaited<ReturnType<typeof stat>>)
      readFileMock.mockResolvedValue('file contents')

      const result = await resolveTextOrFile('/path/to/file.json')

      expect(readFileMock).toHaveBeenCalledWith('/path/to/file.json', 'utf8')
      expect(result).toEqual({source: '"/path/to/file.json"', value: 'file contents'})
    })

    it('treats the value as raw contents when it does not resolve to a file', async () => {
      statMock.mockRejectedValue(new Error('ENOENT'))

      const result = await resolveTextOrFile('{"raw":true}')

      expect(readFileMock).not.toHaveBeenCalled()
      expect(result).toEqual({source: 'the provided contents', value: '{"raw":true}'})
    })

    it('throws "File not found" when the value looks like a missing file path', async () => {
      statMock.mockRejectedValue(new Error('ENOENT'))

      await expect(resolveTextOrFile('not-found.json')).rejects.toThrow('File not found: "not-found.json"')
    })

    it('throws when the resolved file cannot be read', async () => {
      statMock.mockResolvedValue({isFile: () => true} as Awaited<ReturnType<typeof stat>>)
      readFileMock.mockRejectedValue(new Error('EACCES'))

      await expect(resolveTextOrFile('/path/to/file.json')).rejects.toThrow(
        'Could not read file at "/path/to/file.json"',
      )
    })
  })
})
