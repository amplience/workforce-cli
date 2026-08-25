import {Flags} from '@oclif/core'
import {captureOutput} from '@oclif/test'
import {readFileSync} from 'node:fs'
import {mkdtemp, readFile, rm, stat} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {ImporterDefinition} from '../lib/import/importer.js'

import {buildDependencyStages} from '../commands/shared/import-transports.service.js'
import * as credentials from '../lib/credentials.js'
import {confirm} from '../lib/prompts.js'
import {ImportBaseCommand, importFlags} from './import-base-command.js'

vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>()
  return {
    ...actual,
    readFile: vi.fn(),
    stat: vi.fn(),
  }
})

vi.mock('../lib/prompts.js', () => ({
  confirm: vi.fn(),
  input: vi.fn(),
}))

vi.mock('../commands/shared/import-transports.service.js', () => ({
  buildDependencyStages: vi.fn(),
}))

const readFileMock = vi.mocked(readFile)
const statMock = vi.mocked(stat)
const confirmMock = vi.mocked(confirm)
const buildDependencyStagesMock = vi.mocked(buildDependencyStages)

type Item = {id?: string; label: string}

function enoent(): Error & {code: string} {
  const error = new Error('ENOENT') as Error & {code: string}
  error.code = 'ENOENT'
  return error
}

function makeDef(): ImporterDefinition<Item, Item & {id: string}, Item, Item> {
  return {
    buildCreate: (item) => item,
    buildUpdate: (item) => item,
    existingKey: (entity) => entity.label,
    kind: 'thing',
    label: (item) => item.label,
    matchKey: (item) => item.label,
    parse: (contents) => JSON.parse(contents) as Item[],
    sourceId: (item) => item.id,
    transport: {
      create: async (item) => ({...item, id: 'created-id'}),
      list: async () => [],
      update: async (item) => ({...item, id: 'updated-id'}),
    },
  }
}

class TestImportCommand extends ImportBaseCommand<typeof TestImportCommand> {
  static enableJsonFlag = true
  static flags = {
    ...importFlags,
    'dependencies-dir': Flags.string(),
    'with-dependencies': Flags.boolean({default: false}),
  }

  async run(): Promise<unknown> {
    const def = makeDef()

    if (!this.flags['with-dependencies']) {
      return this.runImport({def, entityNoun: 'thing'})
    }

    const dir = await this.resolveDependenciesDir()
    return this.importWithDependencies({def, dir, entityNoun: 'thing'})
  }
}

describe('ImportBaseCommand secrets handling', () => {
  let logDir: string
  let logFile: string
  let originalColumns: string | undefined

  beforeEach(async () => {
    vi.clearAllMocks()
    logDir = await mkdtemp(path.join(tmpdir(), 'import-base-command-'))
    logFile = path.join(logDir, 'run.log')

    originalColumns = process.env.COLUMNS
    process.env.COLUMNS = '200'

    vi.spyOn(credentials, 'getDefaultProfile').mockResolvedValue('test-profile')
    vi.spyOn(credentials, 'getProfile').mockResolvedValue({hubId: 'test-hub', token: 'test-token'})

    confirmMock.mockResolvedValue(true)
    // Every --file value in these tests is raw JSON, never a real path.
    statMock.mockRejectedValue(enoent())
    buildDependencyStagesMock.mockResolvedValue([])
  })

  afterEach(async () => {
    process.env.COLUMNS = originalColumns
    vi.restoreAllMocks()
    await rm(logDir, {force: true, recursive: true})
  })

  describe('--secrets-file resolution', () => {
    it('errors when the secrets file cannot be read', async () => {
      readFileMock.mockRejectedValue(enoent())

      const {error} = await captureOutput(async () =>
        TestImportCommand.run([
          '--file',
          JSON.stringify([{label: 'Item 1'}]),
          '--secrets-file',
          './missing-secrets.json',
          '--force',
          '--log-file',
          logFile,
        ]),
      )

      expect(error?.message).to.contain('Could not read file at "./missing-secrets.json"')
    })

    it('errors when the secrets file is not valid JSON', async () => {
      readFileMock.mockResolvedValue('not json')

      const {error} = await captureOutput(async () =>
        TestImportCommand.run([
          '--file',
          JSON.stringify([{label: 'Item 1'}]),
          '--secrets-file',
          './secrets.json',
          '--force',
          '--log-file',
          logFile,
        ]),
      )

      expect(error?.message).to.contain('Secrets file is not valid JSON')
    })

    it('errors when the secrets file has no "secrets" array', async () => {
      readFileMock.mockResolvedValue('{}')

      const {error} = await captureOutput(async () =>
        TestImportCommand.run([
          '--file',
          JSON.stringify([{label: 'Item 1'}]),
          '--secrets-file',
          './secrets.json',
          '--force',
          '--log-file',
          logFile,
        ]),
      )

      expect(error?.message).to.contain('Secrets file must contain a "secrets" array')
    })
  })

  describe('importWithDependencies secrets wiring', () => {
    it('warns about a placeholder left unresolved in the main import file', async () => {
      const file = JSON.stringify([{label: 'Item {{WORKFORCE_CLI:WEBHOOKS:X:SECRET}}'}])

      const {stderr} = await captureOutput(async () =>
        TestImportCommand.run([
          '--file',
          file,
          '--with-dependencies',
          '--dependencies-dir',
          './deps',
          '--force',
          '--log-file',
          logFile,
        ]),
      )

      // The warning line-wraps at the terminal width, so assert on shorter fragments either side of it.
      expect(stderr).to.contain('Placeholder {{WORKFORCE_CLI:WEBHOOKS:X:SECRET}} in the provided')
      expect(stderr).to.contain('was not replaced by --secrets-file')
    })

    it('logs a placeholder left unresolved in a dependency file', async () => {
      buildDependencyStagesMock.mockImplementation(async (_token, _hubId, dir, options) => {
        options.onUnresolvedPlaceholders?.(['{{WORKFORCE_CLI:WEBHOOKS:Y:SECRET}}'], path.join(dir, 'webhooks'))
        return []
      })

      await captureOutput(async () =>
        TestImportCommand.run([
          '--file',
          JSON.stringify([{label: 'Item 1'}]),
          '--with-dependencies',
          '--dependencies-dir',
          './deps',
          '--force',
          '--log-file',
          logFile,
        ]),
      )

      const contents = readFileSync(logFile, 'utf8')
      expect(contents).toContain(
        `Placeholder {{WORKFORCE_CLI:WEBHOOKS:Y:SECRET}} in ${path.join('./deps', 'webhooks')} was not replaced by --secrets-file`,
      )
    })

    it('logs replaced secret placeholders from a dependency file', async () => {
      buildDependencyStagesMock.mockImplementation(async (_token, _hubId, dir, options) => {
        options.onReplacedSecrets?.(['{{WORKFORCE_CLI:WEBHOOKS:Z:SECRET}}'], path.join(dir, 'webhooks'))
        return []
      })
      readFileMock.mockResolvedValue(
        JSON.stringify({secrets: [{from: '{{WORKFORCE_CLI:WEBHOOKS:Z:SECRET}}', to: 'real-secret'}]}),
      )

      await captureOutput(async () =>
        TestImportCommand.run([
          '--file',
          JSON.stringify([{label: 'Item 1'}]),
          '--with-dependencies',
          '--dependencies-dir',
          './deps',
          '--secrets-file',
          './secrets.json',
          '--force',
          '--log-file',
          logFile,
        ]),
      )

      const contents = readFileSync(logFile, 'utf8')
      expect(contents).toContain(
        `Replaced secret placeholder "{{WORKFORCE_CLI:WEBHOOKS:Z:SECRET}}" in ${path.join('./deps', 'webhooks')}`,
      )
    })
  })
})
