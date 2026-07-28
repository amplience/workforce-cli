import {Flags} from '@oclif/core'
import {captureOutput} from '@oclif/test'
import {beforeEach, describe, expect, it, vi} from 'vitest'

import type {ImportResult, ImportSummary} from '../types/import.js'

import * as credentials from '../lib/credentials.js'
import * as fileLogger from '../lib/file-logger.js'
import {importFlags} from '../lib/import/import-flags.js'
import {input} from '../lib/prompts.js'
import {BaseImportCommand} from './import-command.js'

vi.mock('../lib/prompts.js', () => ({confirm: vi.fn(), input: vi.fn()}))
vi.mock('../lib/file-logger.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/file-logger.js')>()
  return {...actual, FileLogger: {open: vi.fn(() => {})}}
})

const inputMock = vi.mocked(input)
const fileLoggerOpenMock = vi.mocked(fileLogger.FileLogger.open)

function mockProfile() {
  vi.spyOn(credentials, 'getDefaultProfile').mockResolvedValue('test-profile')
  vi.spyOn(credentials, 'getProfile').mockResolvedValue({hubId: 'hub-1', token: 'tok-1'})
}

// Concrete subcommand used across tests.
class ImportCmd extends BaseImportCommand<typeof ImportCmd> {
  static enableJsonFlag = true
  static flags = {
    ...importFlags({noun: 'items'}),
    replace: Flags.boolean({required: false}),
  }

  async run(): Promise<ImportSummary> {
    const {items, source} = await this.resolveImportItems({
      emptyMessage: (src) => `No items found in ${src}`,
      parse: (contents) => JSON.parse(contents) as ImportResult[],
    })

    return this.runImport({
      formatResultLines: (r) => [`Imported "${r.label}"`],
      items,
      label: (item) => `Importing "${(item as ImportResult).label}"`,
      noun: {plural: 'items', singular: 'item'},
      process: async (item) => item as ImportResult,
      source,
    })
  }
}

describe('BaseImportCommand', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    inputMock.mockReset()
    fileLoggerOpenMock.mockReset().mockReturnValue(undefined as unknown as fileLogger.FileLogger)
    mockProfile()
  })

  describe('resolveImportItems', () => {
    it('parses valid file contents and returns items + source', async () => {
      const contents = JSON.stringify([{action: 'created', label: 'a'}])
      const {result} = await captureOutput<ImportSummary>(async () => ImportCmd.run(['--file', contents]))
      expect(result?.total).toBe(1)
    })

    it('errors when parse throws', async () => {
      const {error} = await captureOutput(async () => ImportCmd.run(['--file', 'not-json']))
      expect(error?.message).toContain('Unexpected token')
    })

    it('errors when parsed array is empty', async () => {
      const {error} = await captureOutput(async () => ImportCmd.run(['--file', '[]']))
      expect(error?.message).toContain('No items found in')
    })
  })

  describe('runImport', () => {
    it('produces the correct headline log on a real run', async () => {
      const contents = JSON.stringify([{action: 'created', label: 'x'}])
      const {stdout} = await captureOutput(async () => ImportCmd.run(['--file', contents]))
      expect(stdout).toContain('Importing 1 item from')
    })

    it('produces a dry-run headline', async () => {
      const contents = JSON.stringify([{action: 'created', label: 'x'}])
      const {stdout} = await captureOutput(async () => ImportCmd.run(['--file', contents, '--dry-run']))
      expect(stdout).toContain('Previewing import of 1 item from')
    })

    it('returns the built summary', async () => {
      const contents = JSON.stringify([
        {action: 'created', label: 'a'},
        {action: 'updated', label: 'b'},
      ])
      const {result} = await captureOutput<ImportSummary>(async () => ImportCmd.run(['--file', contents]))
      expect(result?.total).toBe(2)
      expect(result?.counts).toEqual({created: 1, failed: 0, skipped: 0, updated: 1})
    })

    it('opens and closes the log file when --log-file is set', async () => {
      const log = {close: vi.fn().mockResolvedValue(undefined as unknown as fileLogger.FileLogger), write: vi.fn()}
      fileLoggerOpenMock.mockReturnValue(log as unknown as fileLogger.FileLogger)

      const contents = JSON.stringify([{action: 'created', label: 'x'}])
      await captureOutput(async () => ImportCmd.run(['--file', contents, '--log-file', './import.log']))

      expect(fileLoggerOpenMock).toHaveBeenCalledOnce()
      expect(log.close).toHaveBeenCalledOnce()
    })
  })
})
