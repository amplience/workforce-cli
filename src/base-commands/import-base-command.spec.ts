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
      expect(stderr).to.contain('Secret {{WORKFORCE_CLI:WEBHOOKS:X:SECRET}} in the provided')
      expect(stderr).to.contain('was not replaced by --secrets-file')
    })

    it('logs a placeholder left unresolved in a dependency file', async () => {
      buildDependencyStagesMock.mockImplementation(async (_token, _hubId, dir, options) => {
        options.onApplyReplacements?.(
          {
            replaced: new Set(),
            result: '',
            unresolved: new Set(['{{WORKFORCE_CLI:WEBHOOKS:Y:SECRET}}']),
            unused: new Set(),
          },
          path.join(dir, 'webhooks'),
          'secrets',
        )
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
        `Secret {{WORKFORCE_CLI:WEBHOOKS:Y:SECRET}} in the provided contents was not replaced by --secrets-file`,
      )
    })

    it('logs replaced secret placeholders from a dependency file', async () => {
      buildDependencyStagesMock.mockImplementation(async (_token, _hubId, dir, options) => {
        options.onApplyReplacements?.(
          {
            replaced: new Set(['{{WORKFORCE_CLI:WEBHOOKS:Z:SECRET}}']),
            result: '',
            unresolved: new Set(),
            unused: new Set(),
          },
          path.join(dir, 'webhooks'),
          'secrets',
        )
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
      expect(contents).toContain(`Replaced Secret "{{WORKFORCE_CLI:WEBHOOKS:Z:SECRET}}" in the provided contents`)
    })
  })

  describe('--substitutions-file resolution', () => {
    it('errors when the substitutions file cannot be read', async () => {
      readFileMock.mockRejectedValue(enoent())

      const {error} = await captureOutput(async () =>
        TestImportCommand.run([
          '--file',
          JSON.stringify([{label: 'Item 1'}]),
          '--substitutions-file',
          './missing-substitutions.json',
          '--force',
          '--log-file',
          logFile,
        ]),
      )

      expect(error?.message).to.contain('Could not read file at "./missing-substitutions.json"')
    })

    it('errors when the substitutions file is not valid JSON', async () => {
      readFileMock.mockResolvedValue('not json')

      const {error} = await captureOutput(async () =>
        TestImportCommand.run([
          '--file',
          JSON.stringify([{label: 'Item 1'}]),
          '--substitutions-file',
          './substitutions.json',
          '--force',
          '--log-file',
          logFile,
        ]),
      )

      expect(error?.message).to.contain('Substitutions file is not valid JSON')
    })

    it('errors when the substitutions file has no "substitutions" array', async () => {
      readFileMock.mockResolvedValue('{}')

      const {error} = await captureOutput(async () =>
        TestImportCommand.run([
          '--file',
          JSON.stringify([{label: 'Item 1'}]),
          '--substitutions-file',
          './substitutions.json',
          '--force',
          '--log-file',
          logFile,
        ]),
      )

      expect(error?.message).to.contain('Substitutions file must contain a "substitutions" array')
    })
  })

  describe('substitutions handling', () => {
    it('replaces values from a substitutions file and logs them', async () => {
      readFileMock.mockResolvedValue(JSON.stringify({substitutions: [{from: 'old-hub', to: 'new-hub'}]}))

      await captureOutput(async () =>
        TestImportCommand.run([
          '--file',
          JSON.stringify([{label: 'old-hub'}]),
          '--substitutions-file',
          './substitutions.json',
          '--force',
          '--log-file',
          logFile,
        ]),
      )

      const contents = readFileSync(logFile, 'utf8')
      expect(contents).toContain('Replaced Substitution "old-hub" in the provided')
    })

    it('warns when a substitution value never matches anything', async () => {
      readFileMock.mockResolvedValue(JSON.stringify({substitutions: [{from: 'absent', to: 'x'}]}))

      const {stderr} = await captureOutput(async () =>
        TestImportCommand.run([
          '--file',
          JSON.stringify([{label: 'Item 1'}]),
          '--substitutions-file',
          './substitutions.json',
          '--force',
          '--log-file',
          logFile,
        ]),
      )

      expect(stderr).to.contain('Substitution "absent" in the provided')
      expect(stderr).to.contain('did not match anything')
    })

    it('warns when a substitution value remains after replacement', async () => {
      readFileMock.mockResolvedValue(JSON.stringify({substitutions: [{from: 'tkn', to: 'tkntkn'}]}))

      const {stderr} = await captureOutput(async () =>
        TestImportCommand.run([
          '--file',
          JSON.stringify([{label: 'tkn'}]),
          '--substitutions-file',
          './substitutions.json',
          '--force',
          '--log-file',
          logFile,
        ]),
      )

      expect(stderr).to.contain('Substitution tkn in the provided')
      expect(stderr).to.contain('was not replaced by --substitutions-file')
    })

    it('logs a remaining substitution value from a dependency file', async () => {
      buildDependencyStagesMock.mockImplementation(async (_token, _hubId, dir, options) => {
        options.onApplyReplacements?.(
          {replaced: new Set(), result: '', unresolved: new Set(['a']), unused: new Set()},
          path.join(dir, 'webhooks'),
          'substitutions',
        )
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
      expect(contents).toContain(`Substitution a in the provided contents was not replaced by --substitutions-file`)
    })

    it('logs replaced substitutions from a dependency file', async () => {
      buildDependencyStagesMock.mockImplementation(async (_token, _hubId, dir, options) => {
        options.onApplyReplacements?.(
          {replaced: new Set(['old-hub']), result: '', unresolved: new Set(), unused: new Set()},
          path.join(dir, 'webhooks'),
          'substitutions',
        )
        return []
      })
      readFileMock.mockResolvedValue(JSON.stringify({substitutions: [{from: 'old-hub', to: 'new-hub'}]}))

      await captureOutput(async () =>
        TestImportCommand.run([
          '--file',
          JSON.stringify([{label: 'Item 1'}]),
          '--with-dependencies',
          '--dependencies-dir',
          './deps',
          '--substitutions-file',
          './substitutions.json',
          '--force',
          '--log-file',
          logFile,
        ]),
      )

      const contents = readFileSync(logFile, 'utf8')
      expect(contents).toContain(`Replaced Substitution "old-hub" in the provided contents`)
    })
  })
})
