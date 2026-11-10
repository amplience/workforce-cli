import {Flags} from '@oclif/core'
import {captureOutput} from '@oclif/test'
import {readFileSync} from 'node:fs'
import {mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {ImporterDefinition} from '../lib/import/importer.js'

import {buildDependencyStages} from '../commands/shared/import-transports.service.js'
import * as credentials from '../lib/credentials.js'
import {getDefaultLogFilePath} from '../lib/file-logger.js'
import {confirm} from '../lib/prompts.js'
import {ImportBaseCommand} from './import-base-command.js'
import {importFlags} from './import-flags.js'

vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>()
  return {
    ...actual,
    mkdir: vi.fn(),
    readdir: vi.fn(),
    readFile: vi.fn(),
    stat: vi.fn(),
    writeFile: vi.fn(),
  }
})

vi.mock('../lib/prompts.js', () => ({
  confirm: vi.fn(),
  input: vi.fn(),
}))

vi.mock('../commands/shared/import-transports.service.js', () => ({
  buildDependencyStages: vi.fn(),
}))

const mkdirMock = vi.mocked(mkdir)
const readdirMock = vi.mocked(readdir)
const readFileMock = vi.mocked(readFile)
const statMock = vi.mocked(stat)
const writeFileMock = vi.mocked(writeFile)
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
    return this.importWithDependencies({def, dir, entityNoun: 'thing', resolveOnly: false})
  }
}

/** Mirrors the real dependency-supporting commands: --dependencies-dir is always required. */
class TestDependencyImportCommand extends ImportBaseCommand<typeof TestDependencyImportCommand> {
  static enableJsonFlag = true
  static flags = {
    ...importFlags,
    'dependencies-dir': Flags.string(),
    'with-dependencies': Flags.boolean({default: false}),
  }

  async run(): Promise<unknown> {
    const def = makeDef()
    const dir = await this.resolveDependenciesDir()
    return this.importWithDependencies({def, dir, entityNoun: 'thing', resolveOnly: !this.flags['with-dependencies']})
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
    // --substitutions-output's directory is treated as already existing and empty by default.
    readdirMock.mockResolvedValue([])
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

    it('logs to the default log file when --log-file is omitted', async () => {
      await captureOutput(async () => TestImportCommand.run(['--file', JSON.stringify([{label: 'Item 1'}]), '--force']))

      const contents = readFileSync(getDefaultLogFilePath('test-profile', 'testimportcommand'), 'utf8')
      expect(contents).toContain('Item 1')
    })

    it('logs a placeholder left unresolved in a dependency file', async () => {
      buildDependencyStagesMock.mockImplementation(async (_token, _hubId, dir, options) => {
        options.transformContents?.('{{WORKFORCE_CLI:WEBHOOKS:Y:SECRET}}', {path: path.join(dir, 'webhooks')})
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
        options.transformContents?.('{{WORKFORCE_CLI:WEBHOOKS:Z:SECRET}}', {path: path.join(dir, 'webhooks')})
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

    it('logs a secret placeholder matched more than once in a dependency file', async () => {
      buildDependencyStagesMock.mockImplementation(async (_token, _hubId, dir, options) => {
        options.transformContents?.('{{WORKFORCE_CLI:WEBHOOKS:Z:SECRET}} {{WORKFORCE_CLI:WEBHOOKS:Z:SECRET}}', {
          path: path.join(dir, 'webhooks'),
        })
        return []
      })
      readFileMock.mockResolvedValue(
        JSON.stringify({secrets: [{from: '{{WORKFORCE_CLI:WEBHOOKS:Z:SECRET}}', to: 'real-secret'}]}),
      )

      const {stderr} = await captureOutput(async () =>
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

      expect(stderr).to.contain('matched more than once')
      const contents = readFileSync(logFile, 'utf8')
      expect(contents).toContain(
        `Secret "{{WORKFORCE_CLI:WEBHOOKS:Z:SECRET}}" in the provided contents matched more than once`,
      )
    })
  })

  describe('dependency-file scanning scope', () => {
    it('does not scan dependency files for secrets/substitutions without --with-dependencies', async () => {
      buildDependencyStagesMock.mockResolvedValue([])

      await captureOutput(async () =>
        TestDependencyImportCommand.run([
          '--file',
          JSON.stringify([{label: 'Item 1'}]),
          '--dependencies-dir',
          './deps',
          '--force',
          '--log-file',
          logFile,
        ]),
      )

      const options = buildDependencyStagesMock.mock.calls[0][3]
      expect(options.transformContents).toBeUndefined()
    })

    it('scans dependency files for secrets/substitutions with --with-dependencies', async () => {
      buildDependencyStagesMock.mockResolvedValue([])

      await captureOutput(async () =>
        TestDependencyImportCommand.run([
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

      const options = buildDependencyStagesMock.mock.calls[0][3]
      expect(options.transformContents).toBeTypeOf('function')
    })

    it('errors as required when --dependencies-dir is empty', async () => {
      const {error} = await captureOutput(async () =>
        TestDependencyImportCommand.run([
          '--file',
          JSON.stringify([{label: 'Item 1'}]),
          '--dependencies-dir',
          '  ',
          '--no-input',
          '--force',
          '--log-file',
          logFile,
        ]),
      )

      expect(error?.message).to.contain('The --dependencies-dir flag is required')
      expect(buildDependencyStagesMock).not.toHaveBeenCalled()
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

    it('warns when a substitution value matches more than once', async () => {
      readFileMock.mockResolvedValue(JSON.stringify({substitutions: [{from: 'old-hub', to: 'new-hub'}]}))

      const {stderr} = await captureOutput(async () =>
        TestImportCommand.run([
          '--file',
          JSON.stringify([{label: 'old-hub'}, {label: 'old-hub'}]),
          '--substitutions-file',
          './substitutions.json',
          '--force',
          '--log-file',
          logFile,
        ]),
      )

      expect(stderr).to.contain('Substitution "old-hub" in the provided')
      expect(stderr).to.contain('matched more than once')
      const contents = readFileSync(logFile, 'utf8')
      expect(contents).toContain('Substitution "old-hub" in the provided contents matched more than once')
    })

    it('aborts when the user declines to continue after a substitution matches more than once', async () => {
      readFileMock.mockResolvedValue(JSON.stringify({substitutions: [{from: 'old-hub', to: 'new-hub'}]}))
      confirmMock.mockResolvedValue(false)

      const {stderr} = await captureOutput(async () =>
        TestImportCommand.run([
          '--file',
          JSON.stringify([{label: 'old-hub'}, {label: 'old-hub'}]),
          '--substitutions-file',
          './substitutions.json',
          '--log-file',
          logFile,
        ]),
      )

      expect(stderr).to.contain('Aborted')
    })

    it('logs a remaining substitution value from a dependency file', async () => {
      buildDependencyStagesMock.mockImplementation(async (_token, _hubId, dir, options) => {
        options.transformContents?.('a', {path: path.join(dir, 'webhooks')})
        return []
      })
      // "a" reintroduces itself via its own replacement, so it remains matchable afterwards.
      readFileMock.mockResolvedValue(JSON.stringify({substitutions: [{from: 'a', to: 'aa'}]}))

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
      expect(contents).toContain(`Substitution a in the provided contents was not replaced by --substitutions-file`)
    })

    it('logs replaced substitutions from a dependency file', async () => {
      buildDependencyStagesMock.mockImplementation(async (_token, _hubId, dir, options) => {
        options.transformContents?.('old-hub', {path: path.join(dir, 'webhooks')})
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

  describe('--substitutions-output', () => {
    it('errors when used without --dry-run', async () => {
      const {error} = await captureOutput(async () =>
        TestImportCommand.run([
          '--file',
          JSON.stringify([{label: 'Item 1'}]),
          '--substitutions-output',
          './out',
          '--force',
          '--log-file',
          logFile,
        ]),
      )

      expect(error?.message).to.contain('The --substitutions-output flag can only be used with --dry-run')
      expect(writeFileMock).not.toHaveBeenCalled()
    })

    it('errors when used with --with-dependencies but without --dry-run', async () => {
      const {error} = await captureOutput(async () =>
        TestImportCommand.run([
          '--file',
          JSON.stringify([{label: 'Item 1'}]),
          '--with-dependencies',
          '--dependencies-dir',
          './deps',
          '--substitutions-output',
          './out',
          '--force',
          '--log-file',
          logFile,
        ]),
      )

      expect(error?.message).to.contain('The --substitutions-output flag can only be used with --dry-run')
      expect(writeFileMock).not.toHaveBeenCalled()
    })

    it('creates the output directory when it does not exist', async () => {
      readdirMock.mockRejectedValue(enoent())

      await captureOutput(async () =>
        TestImportCommand.run([
          '--file',
          JSON.stringify([{label: 'Item 1'}]),
          '--dry-run',
          '--substitutions-output',
          './out',
          '--force',
          '--log-file',
          logFile,
        ]),
      )

      expect(mkdirMock).toHaveBeenCalledWith('./out', {recursive: true})
    })

    it('propagates an error when the output directory is not empty', async () => {
      readdirMock.mockResolvedValue(['existing.json'] as unknown as Awaited<ReturnType<typeof readdir>>)

      const {error} = await captureOutput(async () =>
        TestImportCommand.run([
          '--file',
          JSON.stringify([{label: 'Item 1'}]),
          '--dry-run',
          '--substitutions-output',
          './out',
          '--force',
          '--log-file',
          logFile,
        ]),
      )

      expect(error?.message).to.contain('is not empty')
    })

    it('writes the main file with substitutions applied but secrets left as placeholders', async () => {
      readFileMock.mockResolvedValue(JSON.stringify({substitutions: [{from: 'old', to: 'new'}]}))

      await captureOutput(async () =>
        TestImportCommand.run([
          '--file',
          JSON.stringify([{label: 'old {{WORKFORCE_CLI:WEBHOOKS:X:SECRET}}'}]),
          '--substitutions-file',
          './substitutions.json',
          '--dry-run',
          '--substitutions-output',
          './out',
          '--force',
          '--log-file',
          logFile,
        ]),
      )

      expect(writeFileMock).toHaveBeenCalledWith(
        path.join('./out', 'thing.json'),
        expect.stringContaining('new {{WORKFORCE_CLI:WEBHOOKS:X:SECRET}}'),
        'utf8',
      )
    })

    it('preserves the original file basename when --file resolves to a real path', async () => {
      statMock.mockImplementation(async (value) =>
        String(value) === './import.json'
          ? ({isFile: () => true} as Awaited<ReturnType<typeof stat>>)
          : Promise.reject(enoent()),
      )
      readFileMock.mockImplementation(async (value) => {
        if (String(value) === './import.json') return JSON.stringify([{label: 'Item 1'}])
        throw enoent()
      })

      await captureOutput(async () =>
        TestImportCommand.run([
          '--file',
          './import.json',
          '--dry-run',
          '--substitutions-output',
          './out',
          '--force',
          '--log-file',
          logFile,
        ]),
      )

      expect(writeFileMock).toHaveBeenCalledWith(path.join('./out', 'import.json'), expect.any(String), 'utf8')
    })

    it('still runs the normal dry-run pipeline after writing', async () => {
      const {stdout} = await captureOutput(async () =>
        TestImportCommand.run([
          '--file',
          JSON.stringify([{label: 'Item 1'}]),
          '--dry-run',
          '--substitutions-output',
          './out',
          '--force',
          '--log-file',
          logFile,
        ]),
      )

      expect(stdout).to.contain('Previewing import of 1 thing(s)')
      expect(stdout).to.contain('Import summary (dry run)')
    })

    it('writes each referenced dependency kind to the same directory with --with-dependencies', async () => {
      buildDependencyStagesMock.mockImplementation(async (_token, _hubId, _dir, options) => {
        await options.transformContents?.('{"id":"tone-1","label":"Formal"}', {
          entityKind: 'tone',
          extension: 'jsonl',
          path: 'tones',
        })
        return []
      })

      await captureOutput(async () =>
        TestImportCommand.run([
          '--file',
          JSON.stringify([{label: 'Item 1'}]),
          '--with-dependencies',
          '--dependencies-dir',
          './deps',
          '--dry-run',
          '--substitutions-output',
          './out',
          '--force',
          '--log-file',
          logFile,
        ]),
      )

      expect(writeFileMock).toHaveBeenCalledWith(
        path.join('./out', 'tones.jsonl'),
        '{"id":"tone-1","label":"Formal"}',
        'utf8',
      )
    })
  })
})
