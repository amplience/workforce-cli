import {Flags} from '@oclif/core'
import {captureOutput} from '@oclif/test'
import {readFile, stat} from 'node:fs/promises'
import {beforeEach, describe, expect, it, vi} from 'vitest'

import {ApiError} from '../lib/api-error.js'
import * as credentials from '../lib/credentials.js'
import {confirm} from '../lib/prompts.js'
import {BaseCommandWithProfile} from './base-command-with-profile.js'

vi.mock('../lib/prompts.js', () => ({
  confirm: vi.fn(),
}))

vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>()
  return {
    ...actual,
    readFile: vi.fn(),
    stat: vi.fn(),
  }
})

const confirmMock = vi.mocked(confirm)
const readFileMock = vi.mocked(readFile)
const statMock = vi.mocked(stat)

function setStderrTty(isTTY: boolean): void {
  Object.defineProperty(process.stderr, 'isTTY', {configurable: true, value: isTTY})
}

class TestCommand extends BaseCommandWithProfile<typeof TestCommand> {
  async run(): Promise<void> {
    const {profile} = this
    this.log(`Hub: ${profile.hubId}, Token: ${profile.token}`)
  }
}

// Error thrown from run() in ThrowingCommand — configured per test.
let errorToThrow: Error | undefined

class ThrowingCommand extends BaseCommandWithProfile<typeof ThrowingCommand> {
  async run(): Promise<void> {
    if (errorToThrow !== undefined) throw errorToThrow
  }
}

// Config for the ConfirmCommand's call to this.confirm(), set per test.
let confirmConfig: {message?: string} = {}

class ConfirmCommand extends BaseCommandWithProfile<typeof ConfirmCommand> {
  static flags = {
    force: Flags.boolean(),
  }

  async run(): Promise<void> {
    const result = await this.confirm(confirmConfig.message)
    this.log(`Result: ${result}`)
  }
}

// Options for the ResolveValueCommand's call to this.resolveFlagValue(), set per test.
let valueOptions: Parameters<BaseCommandWithProfile<typeof ResolveValueCommand>['resolveFlagValue']>[1]

class ResolveValueCommand extends BaseCommandWithProfile<typeof ResolveValueCommand> {
  static enableJsonFlag = true
  static flags = {
    force: Flags.boolean(),
    value: Flags.string(),
  }

  async run(): Promise<void> {
    const result = await this.resolveFlagValue('value', valueOptions)
    this.log(JSON.stringify(result))
  }
}

// Options for the ResolveFileCommand's call to this.resolveFlagFile(), set per test.
let fileOptions: Parameters<BaseCommandWithProfile<typeof ResolveFileCommand>['resolveFlagFile']>[1]

class ResolveFileCommand extends BaseCommandWithProfile<typeof ResolveFileCommand> {
  static enableJsonFlag = true
  static flags = {
    force: Flags.boolean(),
    value: Flags.string(),
  }

  async run(): Promise<void> {
    const result = await this.resolveFlagFile('value', fileOptions)
    this.log(JSON.stringify(result))
  }
}

describe('BaseCommandWithProfile', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    confirmMock.mockReset()
    readFileMock.mockReset()
    statMock.mockReset()
    confirmConfig = {}
    valueOptions = undefined
    fileOptions = undefined
    errorToThrow = undefined
    vi.spyOn(credentials, 'getDefaultProfile').mockResolvedValue('test-profile')
    vi.spyOn(credentials, 'getProfile').mockResolvedValue({hubId: 'test-hub-id', token: 'test-token'})
  })

  describe('profile resolution', () => {
    it('returns profile context when default profile and hub exist', async () => {
      vi.spyOn(credentials, 'getDefaultProfile').mockResolvedValue('test-profile')
      vi.spyOn(credentials, 'getProfile').mockResolvedValue({hubId: 'test-hub-id', token: 'test-token'})

      const {stdout} = await captureOutput(async () => TestCommand.run([]))
      expect(stdout).toMatchInlineSnapshot(`
        "Hub: test-hub-id, Token: test-token
        "
      `)
    })

    it('errors when no default profile is set', async () => {
      vi.spyOn(credentials, 'getDefaultProfile').mockResolvedValue(undefined)

      const {error} = await captureOutput(async () => TestCommand.run([]))
      expect(error?.message).toContain('No default profile is set')
    })

    it('errors when profile does not exist', async () => {
      vi.spyOn(credentials, 'getDefaultProfile').mockResolvedValue('test-profile')
      vi.spyOn(credentials, 'getProfile').mockResolvedValue(undefined)

      const {error} = await captureOutput(async () => TestCommand.run([]))
      expect(error?.message).toContain('Profile "test-profile" does not exist')
    })

    it('errors when no hub is assigned', async () => {
      vi.spyOn(credentials, 'getDefaultProfile').mockResolvedValue('test-profile')
      vi.spyOn(credentials, 'getProfile').mockResolvedValue({token: 'test-token'})

      const {error} = await captureOutput(async () => TestCommand.run([]))
      expect(error?.message).toContain('No hub is assigned to the default profile')
    })

    it('uses the profile from --profile instead of the default', async () => {
      const getDefaultProfile = vi.spyOn(credentials, 'getDefaultProfile')
      vi.spyOn(credentials, 'getProfile').mockImplementation(async (name) =>
        name === 'other-profile' ? {hubId: 'other-hub-id', token: 'other-token'} : undefined,
      )

      const {stdout} = await captureOutput(async () => TestCommand.run(['--profile', 'other-profile']))
      expect(getDefaultProfile).not.toHaveBeenCalled()
      expect(stdout).toMatchInlineSnapshot(`
        "Hub: other-hub-id, Token: other-token
        "
      `)
    })

    it('errors when the --profile profile does not exist', async () => {
      vi.spyOn(credentials, 'getProfile').mockResolvedValue(undefined)

      const {error} = await captureOutput(async () => TestCommand.run(['--profile', 'missing-profile']))
      expect(error?.message).toContain('Profile "missing-profile" does not exist')
    })

    it('errors referencing the overridden profile when it has no hub', async () => {
      vi.spyOn(credentials, 'getProfile').mockResolvedValue({token: 'other-token'})

      const {error} = await captureOutput(async () => TestCommand.run(['--profile', 'other-profile']))
      expect(error?.message).toContain('No hub is assigned to profile "other-profile"')
    })
  })

  describe('confirm', () => {
    it('prompts the user, defaulting to "no", and returns their answer', async () => {
      confirmMock.mockResolvedValue(true)
      confirmConfig = {message: 'Proceed?'}

      const {stdout} = await captureOutput(async () => ConfirmCommand.run([]))
      expect(confirmMock).toHaveBeenCalledWith({default: false, message: 'Proceed?'})
      expect(stdout).toEqual('Result: true\n')
    })

    it('returns the prompt answer when the user declines', async () => {
      confirmMock.mockResolvedValue(false)
      confirmConfig = {message: 'Proceed?'}

      const {stdout} = await captureOutput(async () => ConfirmCommand.run([]))
      expect(stdout).toEqual('Result: false\n')
    })

    it('uses the default message when none is provided', async () => {
      confirmMock.mockResolvedValue(true)

      const {stdout} = await captureOutput(async () => ConfirmCommand.run([]))
      expect(confirmMock).toHaveBeenCalledWith({default: false, message: 'Are you sure?'})
      expect(stdout).toEqual('Result: true\n')
    })

    it('returns true without prompting when --force is used', async () => {
      confirmConfig = {message: 'Proceed?'}

      const {stdout} = await captureOutput(async () => ConfirmCommand.run(['--force']))
      expect(confirmMock).not.toHaveBeenCalled()
      expect(stdout).toEqual('Result: true\n')
    })

    it('returns true under --force even when the terminal is not interactive', async () => {
      setStderrTty(false)

      const {stdout} = await captureOutput(async () => ConfirmCommand.run(['--force']))
      expect(confirmMock).not.toHaveBeenCalled()
      expect(stdout).toEqual('Result: true\n')
    })

    it('errors without prompting when the terminal is not interactive', async () => {
      setStderrTty(false)

      const {error} = await captureOutput(async () => ConfirmCommand.run([]))
      expect(error?.message).toContain('re-run with --force')
      expect(confirmMock).not.toHaveBeenCalled()
    })

    it('errors without prompting under --no-input in an interactive terminal', async () => {
      const {error} = await captureOutput(async () => ConfirmCommand.run(['--no-input']))
      expect(error?.message).toContain('re-run with --force')
      expect(confirmMock).not.toHaveBeenCalled()
    })

    it('returns true under --force even when the terminal is not interactive', async () => {
      setStderrTty(false)

      const {stdout} = await captureOutput(async () => ConfirmCommand.run(['--force']))
      expect(confirmMock).not.toHaveBeenCalled()
      expect(stdout).toEqual('Result: true\n')
    })

    it('errors without prompting when the terminal is not interactive', async () => {
      setStderrTty(false)

      const {error} = await captureOutput(async () => ConfirmCommand.run([]))
      expect(error?.message).toContain('re-run with --force')
      expect(confirmMock).not.toHaveBeenCalled()
    })

    it('errors without prompting under --no-input in an interactive terminal', async () => {
      const {error} = await captureOutput(async () => ConfirmCommand.run(['--no-input']))
      expect(error?.message).toContain('re-run with --force')
      expect(confirmMock).not.toHaveBeenCalled()
    })

    it('returns true under --force even when the terminal is not interactive', async () => {
      setStderrTty(false)

      const {stdout} = await captureOutput(async () => ConfirmCommand.run(['--force']))
      expect(confirmMock).not.toHaveBeenCalled()
      expect(stdout).toEqual('Result: true\n')
    })

    it('errors without prompting when the terminal is not interactive', async () => {
      setStderrTty(false)

      const {error} = await captureOutput(async () => ConfirmCommand.run([]))
      expect(error?.message).toContain('re-run with --force')
      expect(confirmMock).not.toHaveBeenCalled()
    })

    it('errors without prompting under --no-input in an interactive terminal', async () => {
      const {error} = await captureOutput(async () => ConfirmCommand.run(['--no-input']))
      expect(error?.message).toContain('re-run with --force')
      expect(confirmMock).not.toHaveBeenCalled()
    })

    it('returns true under --force even when the terminal is not interactive', async () => {
      setStderrTty(false)

      const {stdout} = await captureOutput(async () => ConfirmCommand.run(['--force']))
      expect(confirmMock).not.toHaveBeenCalled()
      expect(stdout).toEqual('Result: true\n')
    })

    it('errors without prompting when the terminal is not interactive', async () => {
      setStderrTty(false)

      const {error} = await captureOutput(async () => ConfirmCommand.run([]))
      expect(error?.message).toContain('re-run with --force')
      expect(confirmMock).not.toHaveBeenCalled()
    })

    it('errors without prompting under --no-input in an interactive terminal', async () => {
      const {error} = await captureOutput(async () => ConfirmCommand.run(['--no-input']))
      expect(error?.message).toContain('re-run with --force')
      expect(confirmMock).not.toHaveBeenCalled()
    })
  })

  describe('resolveFlagValue', () => {
    it('returns the provided flag value', async () => {
      const {stdout} = await captureOutput(async () => ResolveValueCommand.run(['--value', 'hello']))
      expect(JSON.parse(stdout)).toEqual({source: 'the provided contents', value: 'hello'})
    })

    it('still prompts under --force, which only skips confirmations', async () => {
      const prompt = vi.fn().mockResolvedValue('prompted-value')
      valueOptions = {prompt}

      const {stdout} = await captureOutput(async () => ResolveValueCommand.run(['--force']))
      expect(prompt).toHaveBeenCalledOnce()
      expect(JSON.parse(stdout)).toEqual({source: 'the provided contents', value: 'prompted-value'})
    })

    it('errors without prompting when the terminal is not interactive', async () => {
      setStderrTty(false)
      const prompt = vi.fn().mockResolvedValue('prompted-value')
      valueOptions = {prompt, required: true}

      const {error} = await captureOutput(async () => ResolveValueCommand.run([]))
      expect(error?.message).toContain('The --value flag is required')
      expect(prompt).not.toHaveBeenCalled()
    })

    it('errors without prompting under --no-input in an interactive terminal', async () => {
      const prompt = vi.fn().mockResolvedValue('prompted-value')
      valueOptions = {prompt, required: true}

      const {error} = await captureOutput(async () => ResolveValueCommand.run(['--no-input']))
      expect(error?.message).toContain('The --value flag is required')
      expect(prompt).not.toHaveBeenCalled()
    })

    it('returns an undefined value without prompting when optional and not interactive', async () => {
      setStderrTty(false)
      const prompt = vi.fn()
      valueOptions = {prompt}

      const {stdout} = await captureOutput(async () => ResolveValueCommand.run([]))
      expect(JSON.parse(stdout)).toEqual({source: 'the provided contents'})
      expect(prompt).not.toHaveBeenCalled()
    })

    it('still returns a provided flag value when not interactive', async () => {
      setStderrTty(false)

      const {stdout} = await captureOutput(async () => ResolveValueCommand.run(['--value', 'hello']))
      expect(JSON.parse(stdout)).toEqual({source: 'the provided contents', value: 'hello'})
    })

    it('errors when the flag is required and omitted', async () => {
      valueOptions = {required: true}

      const {error} = await captureOutput(async () => ResolveValueCommand.run([]))
      expect(error?.message).toContain('The --value flag is required')
    })

    it('runs the prompt when the flag is omitted', async () => {
      valueOptions = {prompt: async () => 'prompted-value'}

      const {stdout} = await captureOutput(async () => ResolveValueCommand.run([]))
      expect(JSON.parse(stdout)).toEqual({source: 'the provided contents', value: 'prompted-value'})
    })

    it('returns an undefined value when the flag is omitted with no prompt', async () => {
      const {stdout} = await captureOutput(async () => ResolveValueCommand.run([]))
      expect(JSON.parse(stdout)).toEqual({source: 'the provided contents'})
    })
  })

  describe('resolveFlagFile', () => {
    it('reads the file contents when the value resolves to a file', async () => {
      statMock.mockResolvedValue({isFile: () => true} as Awaited<ReturnType<typeof stat>>)
      readFileMock.mockResolvedValue('file contents')

      const {stdout} = await captureOutput(async () => ResolveFileCommand.run(['--value', '/path/to/file.json']))
      expect(readFileMock).toHaveBeenCalledWith('/path/to/file.json', 'utf8')
      expect(JSON.parse(stdout)).toEqual({source: '"/path/to/file.json"', value: 'file contents'})
    })

    it('treats the value as raw contents when it does not resolve to a file', async () => {
      statMock.mockRejectedValue(new Error('ENOENT'))

      const {stdout} = await captureOutput(async () => ResolveFileCommand.run(['--value', '{"raw":true}']))
      expect(readFileMock).not.toHaveBeenCalled()
      expect(JSON.parse(stdout)).toEqual({source: 'the provided contents', value: '{"raw":true}'})
    })

    it('errors with "File not found" when the value looks like a missing file path', async () => {
      statMock.mockRejectedValue(new Error('ENOENT'))

      const {error} = await captureOutput(async () => ResolveFileCommand.run(['--value', 'not-found.json']))
      expect(error?.message).toContain('File not found: "not-found.json"')
    })

    describe('strict', () => {
      it('reads a file path given as the flag value', async () => {
        statMock.mockResolvedValue({isFile: () => true} as Awaited<ReturnType<typeof stat>>)
        readFileMock.mockResolvedValue('file contents')
        fileOptions = {strict: 'flag'}

        const {stdout} = await captureOutput(async () => ResolveFileCommand.run(['--value', './secret.txt']))
        expect(JSON.parse(stdout)).toEqual({source: '"./secret.txt"', value: 'file contents'})
      })

      it.each(['flag', 'all'] as const)(
        'rejects inline text as the flag value without echoing it (%s)',
        async (strict) => {
          statMock.mockRejectedValue(new Error('ENOENT'))
          fileOptions = {strict}

          const {error} = await captureOutput(async () => ResolveFileCommand.run(['--value', 'hunter2']))
          expect(error?.message).toContain('The --value flag must be the path to an existing file')
          expect(error?.message).not.toContain('hunter2')
        },
      )

      it('uses a prompted answer exactly as typed when strict is "flag"', async () => {
        statMock.mockResolvedValue({isFile: () => true} as Awaited<ReturnType<typeof stat>>)
        fileOptions = {prompt: async () => './not/a/file.txt', strict: 'flag'}

        const {stdout} = await captureOutput(async () => ResolveFileCommand.run([]))
        expect(readFileMock).not.toHaveBeenCalled()
        expect(JSON.parse(stdout)).toEqual({source: 'the provided contents', value: './not/a/file.txt'})
      })

      it('reads a prompted file path when strict is "all"', async () => {
        statMock.mockResolvedValue({isFile: () => true} as Awaited<ReturnType<typeof stat>>)
        readFileMock.mockResolvedValue('file contents')
        fileOptions = {prompt: async () => './secret.txt', strict: 'all'}

        const {stdout} = await captureOutput(async () => ResolveFileCommand.run([]))
        expect(JSON.parse(stdout)).toEqual({source: '"./secret.txt"', value: 'file contents'})
      })

      it.each(['hunter2', '-'])(
        'rejects a prompted answer that is not a file when strict is "all" (%s)',
        async (answer) => {
          statMock.mockRejectedValue(new Error('ENOENT'))
          fileOptions = {prompt: async () => answer, strict: 'all'}

          const {error} = await captureOutput(async () => ResolveFileCommand.run([]))
          expect(error?.message).toContain('answer must be the path to an existing file')
          expect(error?.message).not.toContain('hunter2')
        },
      )
    })

    it('errors when the resolved file cannot be read', async () => {
      statMock.mockResolvedValue({isFile: () => true} as Awaited<ReturnType<typeof stat>>)
      readFileMock.mockRejectedValue(new Error('EACCES'))

      const {error} = await captureOutput(async () => ResolveFileCommand.run(['--value', '/path/to/file.json']))
      expect(error?.message).toContain('Could not read file at "/path/to/file.json"')
    })

    it('errors without prompting when required, omitted and the terminal is not interactive', async () => {
      setStderrTty(false)
      const prompt = vi.fn().mockResolvedValue('prompted')
      fileOptions = {prompt, required: true}

      const {error} = await captureOutput(async () => ResolveFileCommand.run([]))
      expect(error?.message).toContain('The --value flag is required')
      expect(prompt).not.toHaveBeenCalled()
    })

    it('errors without prompting under --no-input in an interactive terminal', async () => {
      const prompt = vi.fn().mockResolvedValue('prompted')
      fileOptions = {prompt, required: true}

      const {error} = await captureOutput(async () => ResolveFileCommand.run(['--no-input']))
      expect(error?.message).toContain('The --value flag is required')
      expect(prompt).not.toHaveBeenCalled()
    })

    it('still prompts under --force, which only skips confirmations', async () => {
      statMock.mockRejectedValue(new Error('ENOENT'))
      const prompt = vi.fn().mockResolvedValue('prompted contents')
      fileOptions = {prompt}

      const {stdout} = await captureOutput(async () => ResolveFileCommand.run(['--force']))
      expect(prompt).toHaveBeenCalledOnce()
      expect(JSON.parse(stdout)).toEqual({source: 'the provided contents', value: 'prompted contents'})
    })
  })

  describe('catch()', () => {
    it('converts a network error to a friendly message', async () => {
      errorToThrow = new ApiError('Failed to reach the Amplience API: ECONNREFUSED', 'network')
      const {error} = await captureOutput(async () => ThrowingCommand.run([]))
      expect(error?.message).toContain('Could not reach the Amplience API')
    })

    it('converts an HTTP auth error to a friendly message', async () => {
      errorToThrow = new ApiError('Failed to fetch flows: 403 Forbidden', 'http', 403)
      const {error} = await captureOutput(async () => ThrowingCommand.run([]))
      expect(error?.message).toContain('Authentication failed')
      expect(error?.message).toContain('workforce whoami')
    })

    it('shows a hub ID error when the error message references the profile hub ID', async () => {
      // Profile hub ID is 'test-hub-id' (from beforeEach mock).
      errorToThrow = new ApiError('Failed to fetch flows: Invalid node ID "test-hub-id"', 'graphql-invalid-id')
      const {error} = await captureOutput(async () => ThrowingCommand.run([]))
      expect(error?.message).toContain('Invalid hub ID in profile')
      expect(error?.message).toContain('workforce profiles set-hub')
    })

    it('does not show a hub ID error when the error references a different node ID', async () => {
      errorToThrow = new ApiError('Failed to fetch flow: Invalid node ID "some-resource-id"', 'graphql-invalid-id')
      const {error} = await captureOutput(async () => ThrowingCommand.run([]))
      expect(error?.message).toContain('Invalid node ID "some-resource-id"')
      expect(error?.message).not.toContain('Invalid hub ID in profile')
    })

    it('passes through unrecognised errors unchanged', async () => {
      errorToThrow = new ApiError('Failed to fetch flows: Some unexpected error', 'graphql')
      const {error} = await captureOutput(async () => ThrowingCommand.run([]))
      expect(error?.message).toContain('Some unexpected error')
    })
  })
})
