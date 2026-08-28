import {readdir, readFile} from 'node:fs/promises'
import {join} from 'node:path'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import {collectExportSecrets, hasSecretSource} from './secrets.service.js'

vi.mock('node:fs/promises', () => ({
  readdir: vi.fn(),
  readFile: vi.fn(),
}))

const readdirMock = vi.mocked(readdir)
const readFileMock = vi.mocked(readFile)

function enoent(): NodeJS.ErrnoException {
  const error = new Error('ENOENT') as NodeJS.ErrnoException
  error.code = 'ENOENT'
  return error
}

describe('secrets.service', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    vi.clearAllMocks()
  })

  describe('hasSecretSource', () => {
    it('is true when --file is provided', () => {
      expect(hasSecretSource({file: './export.json'})).toBe(true)
    })

    it('is true when --dependencies is provided', () => {
      expect(hasSecretSource({dependencies: './deps'})).toBe(true)
    })

    it('is false when neither is provided', () => {
      expect(hasSecretSource({})).toBe(false)
    })
  })

  describe('collectExportSecrets', () => {
    it('finds placeholders in the resolved --file contents', async () => {
      const secrets = await collectExportSecrets({
        fileContents: '{"secret":"{{WORKFORCE_CLI:WEBHOOKS:My Webhook:SECRET}}"}',
      })

      expect(secrets).toEqual(['{{WORKFORCE_CLI:WEBHOOKS:My Webhook:SECRET}}'])
    })

    it('finds placeholders across every .json/.jsonl file under --dependencies, recursively', async () => {
      readdirMock.mockResolvedValueOnce([
        'webhooks.jsonl',
        'brands.json',
        'notes.txt',
        'nested/tones.jsonl',
      ] as unknown as Awaited<ReturnType<typeof readdir>>)
      readFileMock.mockImplementation(async (path) => {
        if (path === join('deps', 'webhooks.jsonl')) return '{{WORKFORCE_CLI:WEBHOOKS:A:SECRET}}'
        if (path === join('deps', 'brands.json')) return '{{WORKFORCE_CLI:WEBHOOKS:A:SECRET}}'
        if (path === join('deps', 'nested', 'tones.jsonl')) return '{{WORKFORCE_CLI:WEBHOOKS:B:SECRET}}'
        throw new Error(`unexpected read: ${String(path)}`)
      })

      const secrets = await collectExportSecrets({dependencies: 'deps'})

      expect(secrets).toEqual(['{{WORKFORCE_CLI:WEBHOOKS:A:SECRET}}', '{{WORKFORCE_CLI:WEBHOOKS:B:SECRET}}'])
      expect(readdirMock).toHaveBeenCalledWith('deps', {recursive: true})
      expect(readFileMock).not.toHaveBeenCalledWith(join('deps', 'notes.txt'), 'utf8')
    })

    it('errors when --dependencies does not exist', async () => {
      readdirMock.mockRejectedValueOnce(enoent())

      await expect(collectExportSecrets({dependencies: './missing'})).rejects.toThrow(
        'Directory not found: "./missing"',
      )
    })

    it('merges and dedupes placeholders from --file and --dependencies', async () => {
      readdirMock.mockResolvedValueOnce(['webhooks.jsonl'] as unknown as Awaited<ReturnType<typeof readdir>>)
      readFileMock.mockResolvedValueOnce('{{WORKFORCE_CLI:WEBHOOKS:A:SECRET}}\n{{WORKFORCE_CLI:WEBHOOKS:B:SECRET}}')

      const secrets = await collectExportSecrets({
        dependencies: 'deps',
        fileContents: '{{WORKFORCE_CLI:WEBHOOKS:A:SECRET}}',
      })

      expect(secrets).toEqual(['{{WORKFORCE_CLI:WEBHOOKS:A:SECRET}}', '{{WORKFORCE_CLI:WEBHOOKS:B:SECRET}}'])
    })
  })
})
