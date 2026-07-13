import {confirm} from '@inquirer/prompts'
import {Flags} from '@oclif/core'
import {captureOutput} from '@oclif/test'
import {readFile, stat} from 'node:fs/promises'
import {beforeEach, describe, expect, it, vi} from 'vitest'

import * as credentials from '../lib/credentials.js'
import {BaseCommandWithProfile} from './base-command-with-profile.js'

vi.mock('@inquirer/prompts', () => ({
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

class TestCommand extends BaseCommandWithProfile<typeof TestCommand> {
  async run(): Promise<void> {
    const {profile} = this
    this.log(`Hub: ${profile.hubId}, Token: ${profile.token}`)
  }
}

// Config for the ConfirmCommand's call to this.confirm(), set per test.
let confirmConfig: {default?: boolean; message?: string} = {}

class ConfirmCommand extends BaseCommandWithProfile<typeof ConfirmCommand> {
  static flags = {
    force: Flags.boolean(),
  }

  async run(): Promise<void> {
    const result = await this.confirm(confirmConfig.message, confirmConfig.default)
    this.log(`Result: ${result}`)
  }
}

// Options for the ResolveBooleanCommand's call to this.resolveFlagBoolean(), set per test.
let booleanOptions: Parameters<BaseCommandWithProfile<typeof ResolveBooleanCommand>['resolveFlagBoolean']>[1]

class ResolveBooleanCommand extends BaseCommandWithProfile<typeof ResolveBooleanCommand> {
  static enableJsonFlag = true
  static flags = {
    force: Flags.boolean(),
    value: Flags.boolean({allowNo: true}),
  }

  async run(): Promise<void> {
    const result = await this.resolveFlagBoolean('value', booleanOptions)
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
    booleanOptions = undefined
    valueOptions = undefined
    fileOptions = undefined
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
      // eslint-disable-next-line unicorn/no-useless-undefined
      vi.spyOn(credentials, 'getDefaultProfile').mockResolvedValue(undefined)

      const {error} = await captureOutput(async () => TestCommand.run([]))
      expect(error?.message).toContain('No default profile is set')
    })

    it('errors when profile does not exist', async () => {
      vi.spyOn(credentials, 'getDefaultProfile').mockResolvedValue('test-profile')
      // eslint-disable-next-line unicorn/no-useless-undefined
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
      // eslint-disable-next-line unicorn/no-useless-undefined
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
    it('prompts the user and returns their answer', async () => {
      confirmMock.mockResolvedValue(true)
      confirmConfig = {default: false, message: 'Proceed?'}

      const {stdout} = await captureOutput(async () => ConfirmCommand.run([]))
      expect(confirmMock).toHaveBeenCalledWith({default: false, message: 'Proceed?'})
      expect(stdout).toEqual('Result: true\n')
    })

    it('returns the prompt answer when the user declines', async () => {
      confirmMock.mockResolvedValue(false)
      confirmConfig = {default: true, message: 'Proceed?'}

      const {stdout} = await captureOutput(async () => ConfirmCommand.run([]))
      expect(stdout).toEqual('Result: false\n')
    })

    it('uses the default message and default value when none are provided', async () => {
      confirmMock.mockResolvedValue(true)

      const {stdout} = await captureOutput(async () => ConfirmCommand.run([]))
      expect(confirmMock).toHaveBeenCalledWith({default: true, message: 'Are you sure?'})
      expect(stdout).toEqual('Result: true\n')
    })

    it('returns the default value without prompting when --force is used', async () => {
      confirmConfig = {default: false, message: 'Proceed?'}

      const {stdout} = await captureOutput(async () => ConfirmCommand.run(['--force']))
      expect(confirmMock).not.toHaveBeenCalled()
      expect(stdout).toEqual('Result: false\n')
    })

    it('defaults to true under --force when no default value is provided', async () => {
      const {stdout} = await captureOutput(async () => ConfirmCommand.run(['--force']))
      expect(confirmMock).not.toHaveBeenCalled()
      expect(stdout).toEqual('Result: true\n')
    })
  })

  describe('resolveFlagBoolean', () => {
    it('returns the flag value when it is provided', async () => {
      const {stdout} = await captureOutput(async () => ResolveBooleanCommand.run(['--value']))
      expect(stdout).toEqual('Result: true\n')
    })

    it('returns a provided false flag value', async () => {
      const {stdout} = await captureOutput(async () => ResolveBooleanCommand.run(['--no-value']))
      expect(stdout).toEqual('Result: false\n')
    })

    it('returns the option default under --force when the flag is omitted', async () => {
      booleanOptions = {default: false}

      const {stdout} = await captureOutput(async () => ResolveBooleanCommand.run(['--force']))
      expect(stdout).toEqual('Result: false\n')
    })

    it('defaults to true under --force when no option default is provided', async () => {
      const {stdout} = await captureOutput(async () => ResolveBooleanCommand.run(['--force']))
      expect(stdout).toEqual('Result: true\n')
    })

    it('errors when the flag is required and omitted', async () => {
      booleanOptions = {required: true}

      const {error} = await captureOutput(async () => ResolveBooleanCommand.run([]))
      expect(error?.message).toContain('The --value flag is required')
    })

    it('runs the prompt when the flag is omitted', async () => {
      const prompt = vi.fn().mockResolvedValue(true)
      booleanOptions = {prompt}

      const {stdout} = await captureOutput(async () => ResolveBooleanCommand.run([]))
      expect(prompt).toHaveBeenCalledOnce()
      expect(stdout).toEqual('Result: true\n')
    })

    it('returns the option default when the flag is omitted and no prompt is provided', async () => {
      booleanOptions = {default: true}

      const {stdout} = await captureOutput(async () => ResolveBooleanCommand.run([]))
      expect(stdout).toEqual('Result: true\n')
    })

    it('returns false when the flag is omitted with no option default or prompt', async () => {
      const {stdout} = await captureOutput(async () => ResolveBooleanCommand.run([]))
      expect(stdout).toEqual('Result: false\n')
    })
  })

  describe('resolveFlagValue', () => {
    it('returns the provided flag value', async () => {
      const {stdout} = await captureOutput(async () => ResolveValueCommand.run(['--value', 'hello']))
      expect(JSON.parse(stdout)).toEqual({source: 'the provided contents', value: 'hello'})
    })

    it('errors when the flag is omitted and --force is used', async () => {
      const {error} = await captureOutput(async () => ResolveValueCommand.run(['--force']))
      expect(error?.message).toContain('The --value flag is required when using --force')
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

    it('does not prompt under --json and errors when the flag is required', async () => {
      const prompt = vi.fn().mockResolvedValue('prompted-value')
      valueOptions = {prompt, required: true}

      const {stdout} = await captureOutput(async () => ResolveValueCommand.run(['--json']))
      expect(prompt).not.toHaveBeenCalled()
      expect(stdout).toContain('"error"')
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

    it('errors when the resolved file cannot be read', async () => {
      statMock.mockResolvedValue({isFile: () => true} as Awaited<ReturnType<typeof stat>>)
      readFileMock.mockRejectedValue(new Error('EACCES'))

      const {error} = await captureOutput(async () => ResolveFileCommand.run(['--value', '/path/to/file.json']))
      expect(error?.message).toContain('Could not read file at "/path/to/file.json"')
    })

    it('does not prompt under --json and errors when the flag is required', async () => {
      const prompt = vi.fn().mockResolvedValue('/path/to/file.json')
      fileOptions = {prompt, required: true}

      const {stdout} = await captureOutput(async () => ResolveFileCommand.run(['--json']))
      expect(prompt).not.toHaveBeenCalled()
      expect(readFileMock).not.toHaveBeenCalled()
      expect(stdout).toContain('"error"')
    })
  })
})
